import { Router } from "express";
import {
  fetchCategories,
  fetchTags,
  fetchColors,
} from "../services/websiteApi";

const router = Router();

const cleanCategory = (cat: any) => ({
  id: cat.id,
  name: cat.name,
  parameters: (cat.parameters || []).map((p: any) => ({
    id: p.id,
    name: p.name,
  })),
});

router.get("/categories", async (_, res) => {
  try {
    const data = await fetchCategories();
    res.json(data.map(cleanCategory));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch categories" });
  }
});

router.get("/tags", async (_, res) => {
  try {
    const data = await fetchTags();
    res.json(data.map((t: any) => ({ id: t.id, name: t.name })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch tags" });
  }
});

router.get("/colors", async (_, res) => {
  try {
    const data = await fetchColors();
    res.json(data.map((c: any) => ({ id: c.id, name: c.name })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch colors" });
  }
});

export default router;
