import axios from "axios";

// ---------- Prompt Builder ----------
function buildFullPrompt(
  weight: string,
  dimensions: string,
  categoryOptions: { id: number; name: string }[],
  tagOptions: { id: number; name: string }[],
  colorOptions: { id: number; name: string }[],
  articles: string[],
  variantCount: number,
  visualDescription?: string,
): string {
  const categoriesList = categoryOptions
    .map((c) => `${c.id}:${c.name}`)
    .join("\n");
  const tagsList = tagOptions.map((t) => `${t.id}:${t.name}`).join("\n");
  const colorsList = colorOptions.map((c) => `${c.id}:${c.name}`).join("\n");

  const articleStr =
    articles.length > 1 ? `(${articles.join(" | ")})` : `(${articles[0]})`;

  let prompt = `Ты – профессиональный копирайтер и менеджер товаров для оптового сайта на русском языке.
Тебе дана информация о товаре: вес, размеры, описание с фото, артикулы.
Ты должен:

1. Выбрать наиболее подходящую КАТЕГОРИЮ из списка ниже (верни ТОЛЬКО числовой id).
2. Выбрать один или несколько ТЕГОВ (верни массив их id), которые точно соответствуют товару.
3. Для каждого варианта товара (вариантов: ${variantCount}) выбрать ЦВЕТ из списка (верни массив цветов в порядке вариантов, каждый элемент – id цвета).
4. Составить:
   - title (заголовок) – обязательно заканчивается на артикулы ${articleStr}
   - description (описание)
   - meta description (короткое описание для HTML)
   - SEO keywords в формате (keyword1, keyword2, ...)

Всё на русском, для оптовых покупателей.

Информация о товаре:
- Вес: ${weight} г.
- Размеры (габариты): ${dimensions}.`;

  if (visualDescription) {
    prompt += `\n- Анализ фото: ${visualDescription}`;
  }

  prompt += `

Доступные категории (id:имя):
${categoriesList}

Доступные теги (id:имя):
${tagsList}

Доступные цвета (id:имя):
${colorsList}

Ответ верни ТОЛЬКО в JSON формате (без Markdown), ровно такой структуры:
{
  "categoryId": число,
  "tagIds": [число, ...],
  "colors": [число, ...],   // длина массива = ${variantCount}
  "title": "...",
  "description": "...",
  "metaDescription": "...",
  "keywords": "keyword1, keyword2, ..."
}`;

  return prompt;
}

// ---------- LLM Call ----------
export async function generateFullProduct(
  weight: string,
  dimensions: string,
  categoryOptions: { id: number; name: string }[],
  tagOptions: { id: number; name: string }[],
  colorOptions: { id: number; name: string }[],
  articles: string[],
  variantCount: number,
  visualDescription?: string,
): Promise<{
  categoryId: number;
  tagIds: number[];
  colors: number[];
  title: string;
  description: string;
  metaDescription: string;
  keywords: string;
}> {
  const provider = process.env.AI_PROVIDER || "local";

  if (provider === "gemini") {
    return callGeminiFull(
      weight,
      dimensions,
      categoryOptions,
      tagOptions,
      colorOptions,
      articles,
      variantCount,
      visualDescription,
    );
  } else {
    return callOllamaFull(
      weight,
      dimensions,
      categoryOptions,
      tagOptions,
      colorOptions,
      articles,
      variantCount,
      visualDescription,
    );
  }
}

// ---------- Gemini Implementation ----------
async function callGeminiFull(
  weight: string,
  dimensions: string,
  categoryOptions: { id: number; name: string }[],
  tagOptions: { id: number; name: string }[],
  colorOptions: { id: number; name: string }[],
  articles: string[],
  variantCount: number,
  visualDescription?: string,
) {
  const key = process.env.GEMINI_API_KEY!;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;
  const prompt = buildFullPrompt(
    weight,
    dimensions,
    categoryOptions,
    tagOptions,
    colorOptions,
    articles,
    variantCount,
    visualDescription,
  );

  const { data } = await axios.post(url, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.6 },
  });

  const text = data.candidates[0].content.parts[0].text;
  const jsonStr = text.replace(/```json|```/g, "").trim();
  return JSON.parse(jsonStr);
}

// ---------- Ollama Implementation ----------
async function callOllamaFull(
  weight: string,
  dimensions: string,
  categoryOptions: { id: number; name: string }[],
  tagOptions: { id: number; name: string }[],
  colorOptions: { id: number; name: string }[],
  articles: string[],
  variantCount: number,
  visualDescription?: string,
) {
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  const model = process.env.OLLAMA_MODEL || "llama3.1";
  const prompt = buildFullPrompt(
    weight,
    dimensions,
    categoryOptions,
    tagOptions,
    colorOptions,
    articles,
    variantCount,
    visualDescription,
  );

  const { data } = await axios.post(`${ollamaUrl}/api/generate`, {
    model,
    prompt,
    stream: false,
    format: "json",
    options: {
      temperature: 0.6,
    },
  });

  return JSON.parse(data.response);
}
