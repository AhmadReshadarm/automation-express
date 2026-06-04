import axios from "axios";

export async function analyzeImage(imageUrl: string): Promise<string> {
  const model = process.env.VISION_MODEL || "llava:13b";
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  try {
    const { data } = await axios.post(
      `${ollamaUrl}/api/generate`,
      {
        model,
        // Neutral prompt: describe only visual features, do NOT name the object
        prompt:
          "Describe the object in the photo: its shape, material, color, any notable parts. Do not name the object or guess its purpose. Reply in Russian, 1-2 sentences.",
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
