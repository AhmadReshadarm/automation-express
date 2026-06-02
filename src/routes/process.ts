import { Router } from "express";
import multer from "multer";
import axios from "axios";
import { parseExcel } from "../services/excelParser";
import { generateFullProduct } from "../services/aiService";
import { analyzeImage } from "../services/imageAnalyzer";
import { createProduct } from "../services/websiteApi";
import { Category, Tag, Color, ProductPayload } from "../types";

const upload = multer({ storage: multer.memoryStorage() });
const router = Router();

// ---------- Helper: vision captions ----------
async function enrichWithVision(
  imageFilenames: string[],
  baseUrl: string,
  useVision: boolean,
): Promise<string> {
  if (!useVision || imageFilenames.length === 0) return "";
  const captions: string[] = [];
  for (const filename of imageFilenames.slice(0, 3)) {
    const url = `${baseUrl}/images/${filename}`;
    try {
      const caption = await analyzeImage(url);
      if (caption) captions.push(`Фото: ${caption}`);
    } catch (err) {
      console.warn(`Vision failed for ${filename}`);
    }
  }
  return captions.join("; ");
}

// ---------- Main processing route ----------
router.post("/", upload.single("excel"), async (req, res) => {
  try {
    const excelBuffer = req.file?.buffer;
    if (!excelBuffer) {
      return res.status(400).json({ error: "No Excel file" });
    }

    const rows = parseExcel(excelBuffer);
    if (rows.length === 0) {
      return res.status(400).json({ error: "Excel is empty" });
    }

    // Fetch full configs from the website API via our own config routes
    const localUrl = `http://localhost:${process.env.PORT || 4000}`;
    const [categories, tags, colors] = await Promise.all([
      axios.get(`${localUrl}/api/config/categories`).then((r) => r.data),
      axios.get(`${localUrl}/api/config/tags`).then((r) => r.data),
      axios.get(`${localUrl}/api/config/colors`).then((r) => r.data),
    ]);

    // Build simplified options for AI
    const categoryOptions = (categories as Category[]).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const tagOptions = (tags as Tag[]).map((t) => ({ id: t.id, name: t.name }));
    const colorOptions = (colors as Color[]).map((c) => ({
      id: c.id,
      name: c.name,
    }));

    // Images: we expect the frontend to send the uploaded filenames array
    // The frontend sends it as a JSON string in 'imageFilenames'
    const allImageFiles: string[] = JSON.parse(req.body.imageFilenames || "[]");

    const useVision = process.env.VISION_ENABLED === "true";
    const baseApiUrl = process.env.BASE_API_URL!;
    const results = [];

    // Group rows by groupId (if present) or article
    const groupMap = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = row.groupId || row.article;
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key)!.push(row);
    }

    for (const [_, variants] of groupMap) {
      // Determine images for the group
      // If any variant has explicit image indices, collect them; otherwise use all uploaded
      let groupImageNames: string[] = [];
      const anySpecific = variants.some((v) => v.imagesIndices);
      if (anySpecific) {
        // Collect all indices from all variants in this group
        const allIndices = new Set<number>();
        variants.forEach((v) => {
          if (v.imagesIndices) {
            v.imagesIndices.split(",").forEach((s) => {
              const i = parseInt(s.trim(), 10) - 1;
              if (i >= 0 && i < allImageFiles.length) allIndices.add(i);
            });
          }
        });
        groupImageNames = Array.from(allIndices).map((i) => allImageFiles[i]);
      } else {
        groupImageNames = allImageFiles;
      }

      const visualCaption = await enrichWithVision(
        groupImageNames,
        baseApiUrl,
        useVision,
      );

      // Articles list
      const articles = variants.map((v) => v.article.toUpperCase());

      // Ask AI for everything (category, tags, colors, content)
      const firstVariant = variants[0];
      const aiResult = await generateFullProduct(
        firstVariant.weight,
        firstVariant.dimensions,
        categoryOptions,
        tagOptions,
        colorOptions,
        articles,
        variants.length,
        visualCaption,
      );

      // Validate and map AI response
      const chosenCategoryId = aiResult.categoryId;
      const chosenTagIds = aiResult.tagIds || [];
      const chosenColors = aiResult.colors || [];

      // If AI returned wrong number of colors, fallback to first color or default
      const colorIds: number[] = [];
      for (let i = 0; i < variants.length; i++) {
        if (
          chosenColors[i] &&
          colorOptions.some((c) => c.id === chosenColors[i])
        ) {
          colorIds.push(chosenColors[i]);
        } else {
          // Fallback: use first available color (or 1)
          colorIds.push(colorOptions[0]?.id ?? 1);
        }
      }

      // Build parameter products based on chosen category
      const category = (categories as Category[]).find(
        (c) => c.id === chosenCategoryId,
      );
      if (!category) {
        results.push({
          success: false,
          articles,
          error: "AI returned invalid category",
        });
        continue;
      }

      const parameterProducts = category.parameters.map((p) => ({
        parameterId: p.id,
        value: "",
      }));

      const setParam = (name: string, value: string) => {
        const paramDef = category.parameters.find((p) =>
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
        // Color for this variant
        const colorId = colorIds[idx] || 1;

        // Images for this variant: if variant has explicit indices, use those; else group images
        let imagesStr = "";
        if (v.imagesIndices) {
          const indices = v.imagesIndices
            .split(",")
            .map((s) => parseInt(s.trim(), 10) - 1);
          imagesStr = indices
            .map((i) => allImageFiles[i])
            .filter(Boolean)
            .join(", ");
        } else {
          imagesStr = groupImageNames.join(", ");
        }

        return {
          price: v.price || "0",
          artical: v.article,
          available: true,
          color: colorId,
          images: imagesStr,
        };
      });

      // Generate URL slug
      const slug =
        aiResult.title
          .replace(/[^a-zA-Zа-яА-Я0-9\s]/g, "")
          .replace(/\s+/g, "_")
          .toLowerCase() +
        "_" +
        articles[0].toLowerCase();

      const payload: ProductPayload = {
        name: aiResult.title,
        url: slug,
        desc: aiResult.description,
        shortDesc: aiResult.metaDescription,
        keywords: aiResult.keywords,
        category: chosenCategoryId,
        tags: chosenTagIds,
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
