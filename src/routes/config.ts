import { Router } from "express";
import {
  fetchCategories,
  fetchTags,
  fetchColors,
} from "../services/websiteApi";

const router = Router();

router.get("/categories", async (_, res) => {
  try {
    const data = await fetchCategories();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: "Failed to fetch categories" });
  }
});

router.get("/tags", async (_, res) => {
  try {
    const data = await fetchTags();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: "Failed to fetch tags" });
  }
});

router.get("/colors", async (_, res) => {
  try {
    const data = await fetchColors();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: "Failed to fetch colors" });
  }
});

export default router;
