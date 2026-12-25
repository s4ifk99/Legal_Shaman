#!/usr/bin/env node
import fs from "node:fs";
import { redactSecrets } from "./lib.mjs";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) process.exit(0);
fs.writeFileSync(file, redactSecrets(fs.readFileSync(file, "utf8")));
