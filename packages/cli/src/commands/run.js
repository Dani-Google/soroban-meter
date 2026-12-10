import { parseArgs } from 'node:util';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createReport, parseSimulation } from '@soroban-meter/core';
import { resolveRpcUrl, simulateTransaction } from '@soroban-meter/rpc';
import { renderReportTable } from '@soroban-meter/report';
import { UsageError } from '../errors.js';
import { loadScenarios } from '../config.js';

function parseLeeway(text) {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 0) throw new UsageError(`--leeway must be a non-negative integer, got "${text}"`);
  return value;
}

export async function runCommand(args, io) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        out: { type: 'string' },
        'rpc-url': { type: 'string' },
        network: { type: 'string' },
        leeway: { type: 'string' },
        json: { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const { values, positionals } = parsed;
  if (positionals.length !== 1) throw new UsageError('usage: meter run <scenarios.json> [options]');
  const outPath = resolve(io.cwd, values.out ?? 'meter-report.json');
  if (!existsSync(dirname(outPath))) {
    throw new UsageError(`--out directory does not exist: ${dirname(outPath)}`);
  }

  const config = loadScenarios(resolve(io.cwd, positionals[0]));
  const network = values.network ?? config.network ?? 'testnet';
  let rpcUrl;
  try {
    rpcUrl = resolveRpcUrl({ network, rpcUrl: values['rpc-url'] ?? config.rpcUrl });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const instructionLeeway = values.leeway === undefined ? config.instructionLeeway : parseLeeway(values.leeway);

  const results = [];
  for (const scenario of config.scenarios) {
    try {
      const simulation = await simulateTransaction({
        rpcUrl,
        transaction: scenario.transaction,
        instructionLeeway,
        fetchImpl: io.fetchImpl,
        retryDelayMs: io.retryDelayMs,
      });
      results.push({ name: scenario.name, ...parseSimulation(simulation) });
    } catch (error) {
      results.push({ name: scenario.name, ...parseSimulation({ error: error.message }) });
    }
  }

  const report = createReport({ network, rpcUrl, scenarios: results });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  io.stdout.write(values.json ? `${JSON.stringify(report, null, 2)}\n` : `${renderReportTable(report)}\n`);
  io.stderr.write(`report written to ${outPath}\n`);
  return results.every((result) => result.ok) ? 0 : 1;
}
