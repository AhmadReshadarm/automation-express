import { Router } from "express";
import { generateFullProduct } from "../services/aiService";
import axios from "axios";
import { Category, Tag, Color } from "../types";

const router = Router();

router.post("/", async (req, res) => {
  try {
    const { weight, dimensions, articles, variantCount, firstImageBase64 } =
      req.body;

    const localUrl = `http://localhost:${process.env.PORT || 4000}`;
    const [categories, tags, colors] = await Promise.all([
      axios
        .get<Category[]>(`${localUrl}/api/config/categories`)
        .then((r) => r.data),
      axios.get<Tag[]>(`${localUrl}/api/config/tags`).then((r) => r.data),
      axios.get<Color[]>(`${localUrl}/api/config/colors`).then((r) => r.data),
    ]);

    // Optionally re-run vision if base64 provided
    let visualCaption = "";
    if (firstImageBase64 && process.env.VISION_ENABLED === "true") {
      try {
        const model = process.env.VISION_MODEL || "llava:13b";
        // Strip data URL prefix
        const rawBase64 = firstImageBase64.includes(",")
          ? firstImageBase64.split(",")[1]
          : firstImageBase64;
        const { data } = await axios.post(
          `${process.env.OLLAMA_URL}/api/generate`,
          {
            model,
            prompt:
              "Describe the object in the photo: its shape, material, color, any notable parts. Do not name the object or guess its purpose. Reply in Russian, 1-2 sentences.",
            images: [rawBase64],
            stream: false,
          },
          { timeout: 90000 },
        );
        visualCaption = data.response.trim();
      } catch (e) {
        console.warn("Vision re-run failed:", e);
      }
    }

    const aiResult = await generateFullProduct(
      weight,
      dimensions,
      categories.map((c) => ({ id: c.id, name: c.name })),
      tags.map((t) => ({ id: t.id, name: t.name })),
      colors.map((c) => ({ id: c.id, name: c.name })),
      articles,
      variantCount,
      visualCaption ? `Фото: ${visualCaption}` : undefined,
    );

    res.json(aiResult);
  } catch (e) {
    console.error("Regen error:", e);
    res.status(500).json({ error: "Regeneration failed" });
  }
});

export default router;
