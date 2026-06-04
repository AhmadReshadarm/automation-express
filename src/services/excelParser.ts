import * as XLSX from "xlsx";
import { ExcelRow } from "../types";

export function parseExcel(buffer: Buffer): ExcelRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" }) as any[];

  if (rawRows.length === 0) return [];

  // Trim all header names to handle spaces like "article "
  const rows = rawRows.map((row) => {
    const cleanRow: any = {};
    for (const key of Object.keys(row)) {
      cleanRow[key.trim()] = row[key];
    }
    return cleanRow;
  });

  const parsed: ExcelRow[] = [];
  for (const row of rows) {
    const article = String(
      row["article"] ||
        row["articale"] ||
        row["artical"] ||
        row["Артикул"] ||
        "",
    ).trim();

    if (!article) {
      console.warn("Skipping row – no article found:", row);
      continue;
    }

    const weight = String(row["weight"] || row["Вес"] || "").trim();
    const dimensions = String(
      row["dimensions"] ||
        row["dimensions (W x L x H)"] ||
        row["Размеры"] ||
        row["Габариты"] ||
        "",
    ).trim();
    const quantityPerBox = String(
      row["шт"] || row["количество"] || row["Кол-во в коробке"] || "",
    ).trim();
    const price = String(row["price"] || row["Цена"] || "0").trim();
    const color = String(row["color"] || row["Цвет"] || "").trim();
    const groupId = String(
      row["group_id"] || row["groupId"] || row["Группа"] || "",
    ).trim();
    const imagesIndices = String(
      row["images"] || row["Изображения"] || "",
    ).trim();

    parsed.push({
      article,
      weight,
      dimensions,
      quantityPerBox,
      price,
      color,
      groupId,
      imagesIndices,
    });
  }

  return parsed;
}
