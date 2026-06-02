import axios from "axios";

export async function analyzeImage(imageUrl: string): Promise<string> {
  const model = process.env.VISION_MODEL || "llava:13b";
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";

  try {
    const { data } = await axios.post(
      `${ollamaUrl}/api/generate`,
      {
        model,
        prompt:
          "Опиши этот товар кратко на русском: что это, цвет, материал, форма, ключевые детали. Максимум 2 предложения.",
        images: [imageUrl],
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
