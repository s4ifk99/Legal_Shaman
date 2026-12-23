#!/usr/bin/env node
import { writeScannerResult } from "./lib.mjs";

const [scanner, outDir, startedAt, error] = process.argv.slice(2);
writeScannerResult(outDir, scanner, {
  status: "failed",
  startedAt,
  error,
  findings: [],
  notes: ["This scanner did not complete. Results are incomplete."],
});
