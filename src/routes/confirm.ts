import { Router } from "express";
import { createProduct } from "../services/websiteApi";
import { ProductPayload } from "../types";

const router = Router();

router.post("/", async (req, res) => {
  try {
    const payloads: ProductPayload[] = req.body.payloads;
    if (!Array.isArray(payloads) || payloads.length === 0) {
      return res.status(400).json({ error: "No products to create" });
    }

    const results: {
      success: boolean;
      name: string;
      productId?: string;
      error?: string;
    }[] = [];
    for (const payload of payloads) {
      try {
        const created = await createProduct(payload);
        results.push({
          success: true,
          name: payload.name,
          productId: created.id,
        });
      } catch (e: any) {
        console.error("Create product failed:", e.response?.data || e.message);
        results.push({ success: false, name: payload.name, error: e.message });
      }
    }

    res.json({ results });
  } catch (e) {
    console.error("Confirm error:", e);
    res.status(500).json({ error: "Creation failed" });
  }
});

export default router;
