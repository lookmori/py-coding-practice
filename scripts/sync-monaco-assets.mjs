import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const packagePath = resolve("node_modules", "monaco-editor", "package.json");
const version = JSON.parse(readFileSync(packagePath, "utf8")).version;
const source = join(dirname(packagePath), "min", "vs");
const destination = resolve("public", "monaco", "vs");
const marker = join(destination, ".version");

if (!existsSync(join(destination, "loader.js")) || !existsSync(marker) || readFileSync(marker, "utf8") !== version) {
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true });
  writeFileSync(marker, version);
  console.log(`Monaco ${version} assets copied to public/monaco/vs`);
}
