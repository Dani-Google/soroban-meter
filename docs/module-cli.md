# Module: cli

Package `@soroban-meter/cli` in `packages/cli`. Provides the `meter` command.

```
meter run <scenarios.json> [--out report.json] [--network testnet] [--rpc-url URL] [--leeway N] [--json]
meter show <report.json> [--markdown]
meter diff <base.json> <head.json> [--max-increase 5%] [--metrics cpuInsns,minResourceFee] [--markdown]
```

Full option and exit code reference: [configuration](configuration.md).

## Structure

| File | Role |
| --- | --- |
| `bin/meter.js` | Entry point; sets the exit code from `main()`. |
| `src/main.js` | `main(argv, io)`: dispatch and error to exit code mapping. Takes streams, `fetch` and `cwd` as arguments so it can be tested in-process. |
| `src/commands/run.js` | Simulate each scenario, write the report, print a table. Fails before simulating when the `--out` directory does not exist. |
| `src/commands/show.js` | Print a report. |
| `src/commands/diff.js` | Compare two reports. |
| `src/config.js` | Load and validate the scenarios file. |
| `src/io.js`, `src/errors.js` | `readJson` and `UsageError` (exit code 2). |

## Tests

`node --test packages/cli/test` runs the CLI with a fake `fetch` and the committed fixtures.
