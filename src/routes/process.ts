import { Router } from "express";
import multer from "multer";
import axios from "axios";
import { parseExcel } from "../services/excelParser";
import { generateFullProduct } from "../services/aiService";
import { createProduct } from "../services/websiteApi";
import { Category, Tag, Color, ProductPayload, ImageMapping } from "../types";
import crypto from "crypto";

const upload = multer({ storage: multer.memoryStorage() });
const router = Router();

// ---------- Helpers ----------
function extractArticle(filename: string): string | null {
  const nameWithoutExt = filename.replace(
    /\.(png|jpg|jpeg|webp|gif|bmp)$/i,
    "",
  );
  const match = nameWithoutExt.match(/^(.+)-\d+$/);
  if (match) return match[1].toUpperCase();
  return nameWithoutExt.toUpperCase();
}

function sortMappingsByNumber(mappings: ImageMapping[]): ImageMapping[] {
  return [...mappings].sort((a, b) => {
    const numA = parseInt(
      a.originalName.match(/-(\d+)\.[a-z]+$/i)?.[1] || "0",
      10,
    );
    const numB = parseInt(
      b.originalName.match(/-(\d+)\.[a-z]+$/i)?.[1] || "0",
      10,
    );
    return numA - numB;
  });
}

async function fetchImageAsBase64(imageUrl: string): Promise<string> {
  const response = await axios.get(imageUrl, { responseType: "arraybuffer" });
  const buffer = Buffer.from(response.data, "binary");
  const mime = response.headers["content-type"] || "image/webp";
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

async function analyzeImageBase64(base64data: string): Promise<string> {
  const model = process.env.VISION_MODEL || "llava:13b";
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  try {
    const { data } = await axios.post(
      `${ollamaUrl}/api/generate`,
      {
        model,
        prompt:
          "Describe the object in the photo: its shape, material, color, any notable parts. Do not name the object or guess its purpose. Reply in Russian, 1-2 sentences.",
        images: [base64data],
        stream: false,
      },
      { timeout: 90000 },
    );
    return data.response.trim();
  } catch (error) {
    console.warn("Vision analysis failed:", error);
    return "";
  }
}

function transliterate(text: string): string {
  const map: Record<string, string> = {
    а: "a",
    б: "b",
    в: "v",
    г: "g",
    д: "d",
    е: "e",
    ё: "yo",
    ж: "zh",
    з: "z",
    и: "i",
    й: "y",
    к: "k",
    л: "l",
    м: "m",
    н: "n",
    о: "o",
    п: "p",
    р: "r",
    с: "s",
    т: "t",
    у: "u",
    ф: "f",
    х: "kh",
    ц: "ts",
    ч: "ch",
    ш: "sh",
    щ: "shch",
    ъ: "",
    ы: "y",
    ь: "",
    э: "e",
    ю: "yu",
    я: "ya",
    А: "a",
    Б: "b",
    В: "v",
    Г: "g",
    Д: "d",
    Е: "e",
    Ё: "yo",
    Ж: "zh",
    З: "z",
    И: "i",
    Й: "y",
    К: "k",
    Л: "l",
    М: "m",
    Н: "n",
    О: "o",
    П: "p",
    Р: "r",
    С: "s",
    Т: "t",
    У: "u",
    Ф: "f",
    Х: "kh",
    Ц: "ts",
    Ч: "ch",
    Ш: "sh",
    Щ: "shch",
    Ъ: "",
    Ы: "y",
    Ь: "",
    Э: "e",
    Ю: "yu",
    Я: "ya",
    " ": "_",
    "–": "_",
    "—": "_",
    "«": "",
    "»": "",
    '"': "",
    "×": "x",
    ",": "",
    ".": "",
    ":": "",
    ";": "",
    "!": "",
    "?": "",
    "(": "",
    ")": "",
    "[": "",
    "]": "",
    "{": "",
    "}": "",
    "&": "and",
  };
  let result = "";
  for (const char of text) {
    result += map[char] !== undefined ? map[char] : char;
  }
  result = result.replace(/[^a-zA-Z0-9_]/g, "");
  result = result.replace(/_+/g, "_");
  return result.replace(/^_|_$/g, "").toLowerCase();
}

// ---------- Main route ----------
router.post("/", upload.single("excel"), async (req, res) => {
  try {
    const excelBuffer = req.file?.buffer;
    if (!excelBuffer) return res.status(400).json({ error: "No Excel file" });

    const imageMappings: ImageMapping[] = JSON.parse(
      req.body.imageMappings || "[]",
    );
    const sortedMappings = sortMappingsByNumber(imageMappings);

    // Map images to articles
    const imagesByArticle: Record<string, string[]> = {};
    for (const m of sortedMappings) {
      const article = extractArticle(m.originalName);
      if (!article) continue;
      const url = `${process.env.BASE_API_URL}/images/${m.storedName}`;
      if (!imagesByArticle[article]) imagesByArticle[article] = [];
      imagesByArticle[article].push(url);
    }

    const rows = parseExcel(excelBuffer);
    if (rows.length === 0)
      return res.status(400).json({ error: "No rows with valid article" });

    // Keep only rows that have images
    const articlesWithImages = new Set(Object.keys(imagesByArticle));
    const filteredRows = rows.filter((r) =>
      articlesWithImages.has(r.article.toUpperCase()),
    );

    if (filteredRows.length === 0) {
      return res.status(400).json({
        error: "Ни один артикул из Excel не имеет загруженных изображений.",
      });
    }

    // Group rows: if groupId present use it, otherwise group by article (merge duplicates)
    const groupMap = new Map<string, typeof filteredRows>();
    for (const row of filteredRows) {
      const key = row.groupId ? row.groupId : row.article.toUpperCase();
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key)!.push(row);
    }

    // Fetch clean configs
    const localUrl = `http://localhost:${process.env.PORT || 4000}`;
    const [categories, tags, colors] = await Promise.all([
      axios
        .get<Category[]>(`${localUrl}/api/config/categories`)
        .then((r) => r.data),
      axios.get<Tag[]>(`${localUrl}/api/config/tags`).then((r) => r.data),
      axios.get<Color[]>(`${localUrl}/api/config/colors`).then((r) => r.data),
    ]);

    const useVision = process.env.VISION_ENABLED === "true";
    const results: {
      success: boolean;
      articles: string[];
      productId?: string;
      error?: string;
    }[] = [];

    for (const [_, variants] of groupMap) {
      const articles = variants.map((v) => v.article.toUpperCase());

      // Collect images per variant
      const variantImageUrls: string[][] = variants.map((v) => {
        const art = v.article.toUpperCase();
        return imagesByArticle[art] || [];
      });
      const allGroupImageUrls = ([] as string[]).concat(...variantImageUrls);

      if (allGroupImageUrls.length === 0) {
        console.warn(`Skipping group ${articles.join(",")} – no images`);
        results.push({ success: false, articles, error: "No images" });
        continue;
      }

      // Vision on first image
      let visualCaption = "";
      if (useVision) {
        try {
          const base64 = await fetchImageAsBase64(allGroupImageUrls[0]);
          visualCaption = await analyzeImageBase64(base64);
          if (visualCaption) visualCaption = `Фото: ${visualCaption}`;
        } catch (err) {
          console.warn("Vision failed:", err);
        }
      }

      const firstVariant = variants[0];
      const aiResult = await generateFullProduct(
        firstVariant.weight,
        firstVariant.dimensions,
        categories.map((c) => ({ id: c.id, name: c.name })),
        tags.map((t) => ({ id: t.id, name: t.name })),
        colors.map((c) => ({ id: c.id, name: c.name })),
        articles,
        variants.length,
        visualCaption || undefined,
      );

      // Colors
      const chosenColors = aiResult.colors || [];
      const colorIds: number[] = [];
      for (let i = 0; i < variants.length; i++) {
        if (chosenColors[i] && colors.some((c) => c.id === chosenColors[i])) {
          colorIds.push(chosenColors[i]);
        } else {
          colorIds.push(1);
        }
      }

      // Category (already validated)
      const category = categories.find((c) => c.id === aiResult.categoryId);
      if (!category) {
        results.push({ success: false, articles, error: "Invalid category" });
        continue;
      }

      // Parameters
      const parameterProducts: { parameterId: number; value: string }[] = (
        category.parameters || []
      ).map((p) => ({
        parameterId: p.id,
        value: "",
      }));
      const setParam = (name: string, value: string) => {
        const paramDef = (category.parameters || []).find((p) =>
          p.name.toLowerCase().includes(name.toLowerCase()),
        );
        if (paramDef) {
          const idx = parameterProducts.findIndex(
            (pp) => pp.parameterId === paramDef.id,
          );
          if (idx >= 0) parameterProducts[idx].value = value;
        }
      };
      setParam("вес", `${firstVariant.weight} г`);
      setParam("размер", firstVariant.dimensions);
      setParam("в коробке", `${firstVariant.quantityPerBox} шт`);

      // Build product variants
      const productVariants = variants.map((v, idx) => {
        const imagesUrls = variantImageUrls[idx];
        const imagesStr = imagesUrls
          .map((url) => url.split("/images/")[1])
          .join(", ");
        return {
          price: v.price || "0",
          artical: v.article,
          available: true,
          color: colorIds[idx],
          images: imagesStr,
        };
      });

      // Generate unique URL slug (Latin only, underscore separator)
      const titleWithoutArticle = aiResult.title.split("(")[0].trim();
      const transliteratedTitle = transliterate(titleWithoutArticle).replace(
        /-/g,
        "_",
      );
      const articleCode = articles[0].toLowerCase().replace(/-/g, "_");
      const uniqueSuffix = crypto.randomBytes(3).toString("hex");
      const slug = `${transliteratedTitle}_${articleCode}_${uniqueSuffix}`;

      // Tags: guaranteed single element
      const tagIds = aiResult.tagIds; // already [id] or [1]

      const payload: ProductPayload = {
        name: aiResult.title,
        url: slug,
        desc: aiResult.description,
        shortDesc: aiResult.metaDescription,
        keywords: aiResult.keywords,
        category: aiResult.categoryId,
        tags: tagIds,
        price: null,
        parameterProducts: parameterProducts.filter((pp) => pp.value !== ""),
        productVariants,
      };

      try {
        const result = await createProduct(payload);
        results.push({ success: true, articles, productId: result.id });
      } catch (e: any) {
        console.error("Create product failed:", e.response?.data || e.message);
        results.push({ success: false, articles, error: e.message });
      }
    }

    res.json({ results });
  } catch (e) {
    console.error("Processing error:", e);
    res.status(500).json({ error: "Processing failed" });
  }
});

export default router;
