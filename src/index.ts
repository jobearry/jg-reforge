#!/usr/bin/env node
import { createProgram } from './cli.js';

try {
  await createProgram().parseAsync(process.argv);
} catch (err) {
  console.error(`\njg-reforge: ${(err as Error).message}`);
  process.exitCode = 1;
}
