import { readFileSync, writeFileSync } from "node:fs";

for (const item of ["combobox", "button"]) {
  const path = `dist/components/ui/${item}.js`;
  const code = readFileSync(path, "utf8");
  const alias = 'from "@/lib/utils";';
  if (code.split(alias).length !== 2) throw new Error(`Expected one Assembly utils import in ${path}`);
  writeFileSync(path, code.replace(alias, 'from "../../lib/utils.js";'));
}
