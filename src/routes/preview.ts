import { Router } from "express";
import multer from "multer";
import axios from "axios";
import { parseExcel } from "../services/excelParser";
import { generateFullProduct } from "../services/aiService";
import { Category, Tag, Color, ImageMapping } from "../types";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fieldSize: 50 * 1024 * 1024 }, // 50 MB
});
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

async function analyzeImageBase64(dataUrl: string): Promise<string> {
  // Strip "data:image/...;base64," prefix if present
  const base64Data = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;

  const model = process.env.VISION_MODEL || "llava:13b";
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  try {
    const { data } = await axios.post(
      `${ollamaUrl}/api/generate`,
      {
        model,
        prompt:
          "Describe the object in the photo: its shape, material, color, any notable parts. Do not name the object or guess its purpose. Reply in Russian, 1-2 sentences.",
        images: [base64Data], // raw base64, no prefix
        stream: false,
      },
      { timeout: 90000 },
    );
    return data.response.trim();
  } catch (error: any) {
    console.warn(
      "Vision analysis failed:",
      error?.response?.data || error.message,
    );
    return "";
  }
}

// ---------- Main route ----------
router.post("/", upload.single("excel"), async (req, res) => {
  try {
    const excelBuffer = req.file?.buffer;
    if (!excelBuffer) return res.status(400).json({ error: "No Excel file" });

    const imageMappings: ImageMapping[] = JSON.parse(
      req.body.imageMappings || "[]",
    );
    const imageBase64s: string[] = JSON.parse(req.body.imageBase64s || "[]");

    const sortedMappings = sortMappingsByNumber(imageMappings);

    // Map images by article, storing both URLs and base64 data URLs
    const imagesByArticle: Record<
      string,
      { urls: string[]; base64s: string[] }
    > = {};
    sortedMappings.forEach((m, index) => {
      const article = extractArticle(m.originalName);
      if (!article) return;
      const url = `${process.env.BASE_API_URL}/images/${m.storedName}`;
      const base64 = imageBase64s[index] || "";
      if (!imagesByArticle[article]) {
        imagesByArticle[article] = { urls: [], base64s: [] };
      }
      imagesByArticle[article].urls.push(url);
      imagesByArticle[article].base64s.push(base64);
    });

    const rows = parseExcel(excelBuffer);
    if (rows.length === 0)
      return res.status(400).json({ error: "No rows with valid article" });

    const articlesWithImages = new Set(Object.keys(imagesByArticle));
    const filteredRows = rows.filter((r) =>
      articlesWithImages.has(r.article.toUpperCase()),
    );

    if (filteredRows.length === 0) {
      return res
        .status(400)
        .json({ error: "No articles have uploaded images" });
    }

    // Group rows
    const groupMap = new Map<string, typeof filteredRows>();
    for (const row of filteredRows) {
      const key = row.groupId ? row.groupId : row.article.toUpperCase();
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key)!.push(row);
    }

    const localUrl = `http://localhost:${process.env.PORT || 4000}`;
    const [categories, tags, colors] = await Promise.all([
      axios
        .get<Category[]>(`${localUrl}/api/config/categories`)
        .then((r) => r.data),
      axios.get<Tag[]>(`${localUrl}/api/config/tags`).then((r) => r.data),
      axios.get<Color[]>(`${localUrl}/api/config/colors`).then((r) => r.data),
    ]);

    const useVision = process.env.VISION_ENABLED === "true";
    const previewGroups: any[] = [];

    for (const [groupId, variants] of groupMap) {
      const articles = variants.map((v) => v.article.toUpperCase());

      // Collect images data for variants
      const variantImageUrls: string[][] = [];
      const variantBase64s: string[][] = [];
      let firstImageBase64 = "";

      for (const v of variants) {
        const art = v.article.toUpperCase();
        const data = imagesByArticle[art] || { urls: [], base64s: [] };
        variantImageUrls.push(data.urls);
        variantBase64s.push(data.base64s);
        if (!firstImageBase64 && data.base64s.length > 0) {
          firstImageBase64 = data.base64s[0];
        }
      }

      // Vision analysis using the first image base64 data URL
      let visualCaption = "";
      if (useVision && firstImageBase64) {
        visualCaption = await analyzeImageBase64(firstImageBase64);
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
        visualCaption ? `Фото: ${visualCaption}` : undefined,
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

      const category = categories.find((c) => c.id === aiResult.categoryId);
      const tag = tags.find((t) => t.id === aiResult.tagIds[0]) || {
        id: 1,
        name: "-",
      };

      const variantPreviews = variants.map((v, idx) => ({
        article: v.article,
        price: v.price || "0",
        color: colors.find((c) => c.id === colorIds[idx])?.name || "-",
        colorId: colorIds[idx],
        images: variantImageUrls[idx].map((url) => url.split("/images/")[1]), // filenames
      }));

      const productPayload = {
        name: aiResult.title,
        url: "",
        desc: aiResult.description,
        shortDesc: aiResult.metaDescription,
        keywords: aiResult.keywords,
        category: aiResult.categoryId,
        tags: aiResult.tagIds,
        price: null,
        parameterProducts: [] as any[],
        productVariants: variants.map((v, idx) => ({
          price: v.price || "0",
          artical: v.article,
          available: true,
          color: colorIds[idx],
          images: variantImageUrls[idx]
            .map((url) => url.split("/images/")[1])
            .join(", "),
        })),
      };

      previewGroups.push({
        groupId,
        visualCaption,
        articles,
        title: aiResult.title,
        description: aiResult.description,
        metaDescription: aiResult.metaDescription,
        keywords: aiResult.keywords,
        categoryId: aiResult.categoryId,
        categoryName: category?.name || "Unknown",
        tagId: tag.id,
        tagName: tag.name,
        variantPreviews,
        firstImageUrl: firstImageBase64, // data URL for display
        productPayload,
        regenData: {
          weight: firstVariant.weight,
          dimensions: firstVariant.dimensions,
          articles,
          variantCount: variants.length,
          firstImageBase64,
        },
      });
    }

    res.json({ previewGroups });
  } catch (e) {
    console.error("Preview error:", e);
    res.status(500).json({ error: "Preview failed" });
  }
});

export default router;
