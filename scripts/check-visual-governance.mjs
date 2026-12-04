import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("src");
const strict = process.argv.includes("--strict");
const rules = [
  ["transition-all", /transition-all/g],
  ["animate-pulse", /animate-pulse/g],
  ["hover:scale", /hover:scale/g],
  ["hue-gradient", /(?:linear|radial)-gradient\([^)]*(?:#|rgb|hsl)/g],
];
const ignored = new Set(["node_modules", ".next", "public"]);
const findings = [];

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(target);
    else if (/\.(tsx?|css|scss|html)$/.test(entry.name)) {
      const content = await readFile(target, "utf8");
      for (const [name, pattern] of rules) {
        for (const match of content.matchAll(pattern)) {
          const line = content.slice(0, match.index).split("\n").length;
          findings.push({ name, file: path.relative(process.cwd(), target), line });
        }
      }
    }
  }
}

await walk(root);
if (!findings.length) {
  console.log("Visual governance: no forbidden patterns found in src/");
  process.exit(0);
}

console.warn(`Visual governance: ${findings.length} finding(s)`);
for (const finding of findings) console.warn(`- ${finding.name}: ${finding.file}:${finding.line}`);
if (strict) process.exit(1);
console.log("Non-strict mode: findings are reported for review and do not fail the build.");
