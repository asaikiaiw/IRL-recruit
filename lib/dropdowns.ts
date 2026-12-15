// Reads the dropdown lists ("data validation") of an .xlsx sheet. SheetJS does not expose them,
// so this looks inside the file, which is a zip of XML. Works for Excel and Google Sheets exports.
import type * as XLSXType from "xlsx";

const elements = (node: Document | Element, name: string) => [...node.getElementsByTagName("*")].filter((e) => e.localName === name);

function columnNumber(letters: string) {
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

// Values of a range such as Lists!$A$2:$A$20, 'My Lists'!A:A, or a named range.
function rangeValues(XLSX: typeof XLSXType, wb: XLSXType.WorkBook, formula: string, ownSheet: string): string[] {
  const named = wb.Workbook?.Names?.find((n) => n.Name === formula);
  const ref = (named?.Ref ?? formula).replace(/^=/, "");
  const bang = ref.lastIndexOf("!");
  const name = bang < 0 ? ownSheet : ref.slice(0, bang).replace(/^'|'$/g, "").replace(/''/g, "'");
  const sheet = wb.Sheets[name];
  const m = ref.slice(bang + 1).replace(/\$/g, "").match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/);
  if (!sheet?.["!ref"] || !m) return [];
  const used = XLSX.utils.decode_range(sheet["!ref"]);
  const [c1, c2] = [columnNumber(m[1]), columnNumber(m[3] ?? m[1])];
  const r1 = m[2] ? Number(m[2]) - 1 : used.s.r;
  const r2 = m[4] ? Number(m[4]) - 1 : m[3] || !m[2] ? used.e.r : r1;
  const out: string[] = [];
  for (let r = r1; r <= Math.min(r2, used.e.r); r++) {
    for (let c = c1; c <= c2; c++) out.push(String(sheet[XLSX.utils.encode_cell({ r, c })]?.v ?? ""));
  }
  return out;
}

// Returns {sheet column index: choices} for the first sheet.
export function readDropdowns(XLSX: typeof XLSXType, wb: XLSXType.WorkBook, data: ArrayBuffer): Record<number, string[]> {
  const zip = XLSX.CFB.read(new Uint8Array(data), { type: "array" });
  const xml = (path: string) => {
    const file = XLSX.CFB.find(zip, path);
    return file ? new DOMParser().parseFromString(new TextDecoder().decode(new Uint8Array(file.content as number[])), "application/xml") : null;
  };
  const workbook = xml("/xl/workbook.xml");
  const rels = xml("/xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) return {};
  const first = elements(workbook, "sheet")[0];
  const rid = first?.getAttribute("r:id");
  const target = elements(rels, "Relationship").find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target");
  const sheet = target && xml(target.startsWith("/") ? target : `/xl/${target}`);
  if (!sheet) return {};

  const lists: Record<number, Set<string>> = {};
  for (const rule of elements(sheet, "dataValidation")) {
    if (rule.getAttribute("type") !== "list") continue;
    const formula = elements(rule, "formula1")[0]?.textContent?.trim();
    const sqref = rule.getAttribute("sqref") ?? elements(rule, "sqref")[0]?.textContent;
    if (!formula || !sqref) continue;
    const values = formula.startsWith('"')
      ? formula.slice(1, -1).replace(/""/g, '"').split(",")
      : rangeValues(XLSX, wb, formula, first.getAttribute("name")!);
    for (const area of sqref.trim().split(/\s+/)) {
      const column = area.match(/^\$?([A-Z]+)/)?.[1];
      if (!column) continue;
      const set = (lists[columnNumber(column)] ??= new Set());
      values.map((v) => v.trim()).filter(Boolean).forEach((v) => set.add(v));
    }
  }
  return Object.fromEntries(Object.entries(lists).filter(([, v]) => v.size).map(([k, v]) => [k, [...v]]));
}
