/** Parse the first table of a CSV/TSV roster, including quoted delimiters and newlines. */
export function parseCsvRows(content: string): string[][] {
  const csv = content.replace(/^\uFEFF/, "");
  const firstLine = csv.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (char === '"' && quoted && csv[index + 1] === '"') { field += '"'; index += 1; }
    else if (char === '"' && (quoted || field === "")) quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(field); field = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && csv[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = []; field = "";
    } else field += char;
  }
  if (quoted) throw new Error("CSV 文件中的引号没有正确闭合。");
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}
