import * as XLSX from "xlsx";
import { ExcelRow } from "../types";

export function parseExcel(buffer: Buffer): ExcelRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" }) as any[];

  return rows.map((row) => ({
    article: String(row["article"] || row["articale"] || "").trim(),
    weight: String(row["weight"] || "").trim(),
    dimensions: String(
      row["dimensions"] || row["dimensions (W x L x H)"] || "",
    ).trim(),
    quantityPerBox: String(row["шт"] || "").trim(),
    price: String(row["price"] || "").trim(),
    color: String(row["color"] || "").trim(),
    groupId: String(row["group_id"] || row["groupId"] || "").trim(),
    imagesIndices: String(row["images"] || "").trim(),
  }));
}
