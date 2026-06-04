import axios from "axios";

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

  const shownArticles = articles.slice(0, 5);
  const articleEnding = shownArticles.join(" | ");

  let prompt = `Ты – профессиональный копирайтер для оптового сайта на русском языке.
Составь для товара полноценное описание.

- title (заголовок) – **обязательно заканчивается на "(${articleEnding})"**, максимум 150 символов.
- description (описание) – подробное, минимум 2-3 предложения. Опиши товар, его назначение, материал, преимущества, для каких покупателей подходит.
- meta description (короткое описание для HTML) – до 160 символов.
- SEO keywords в формате (keyword1, keyword2, ...)

Также выбери:
- categoryId – наиболее подходящую категорию из списка ниже (ТОЛЬКО числовой id, существующий в списке).
- tagIds – **только один** id тега, который точно соответствует товару. Если ни один тег не подходит, выбери id=1 ("-").
- colors – массив id цветов для каждого варианта (всего ${variantCount}), выбирай из списка. Если цвет не ясен, используй id=1 ("-").

**Точные характеристики товара:** вес = ${weight} г, размеры = ${dimensions}.  
Вес и размеры – самые надёжные данные. Они должны быть решающими при выборе категории и тегов.`;

  if (visualDescription) {
    prompt += `\n\nВизуальное описание (получено автоматически; может содержать ошибки, используй его **только как вспомогательную подсказку**): ${visualDescription}`;
  }

  prompt += `

Доступные категории (id:имя):
${categoriesList}

Доступные теги (id:имя):
${tagsList}

Доступные цвета (id:имя):
${colorsList}

Ответь СТРОГО в JSON (без Markdown):
{
  "categoryId": число,
  "tagIds": [число],
  "colors": [число, ...],
  "title": "...",
  "description": "...",
  "metaDescription": "...",
  "keywords": "keyword1, keyword2, ..."
}`;

  return prompt;
}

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

  // Log vision caption for debugging
  if (visualDescription) {
    console.log("Vision caption used:", visualDescription);
  }

  let result;
  if (provider === "gemini") {
    result = await callGeminiFull(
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
    result = await callOllamaFull(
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

  // Validate category
  const validCategoryIds = categoryOptions.map((c) => c.id);
  if (!validCategoryIds.includes(result.categoryId)) {
    console.warn(
      `AI returned invalid category id ${result.categoryId}, falling back to first category`,
    );
    result.categoryId = categoryOptions[0].id;
  }

  // Force single tag
  if (!Array.isArray(result.tagIds) || result.tagIds.length === 0) {
    result.tagIds = [1];
  } else {
    result.tagIds = [result.tagIds[0]];
  }

  result.title = result.title.substring(0, 255);
  return result;
}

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
    generationConfig: { temperature: 0.7 },
  });

  const text = data.candidates[0].content.parts[0].text;
  const jsonStr = text.replace(/```json|```/g, "").trim();
  return JSON.parse(jsonStr);
}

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
    options: { temperature: 0.7 },
  });

  return JSON.parse(data.response);
}
