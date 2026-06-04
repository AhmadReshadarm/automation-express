import { Router } from "express";
import multer from "multer";
import { uploadImages } from "../services/websiteApi";
import { ImageMapping } from "../types";

const upload = multer({ storage: multer.memoryStorage() });
const router = Router();

router.post("/images", upload.array("images", 100), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0)
      return res.status(400).json({ error: "No files" });

    const filesToUpload = files.map((f) => ({
      buffer: f.buffer,
      originalname: f.originalname,
    }));
    const storedNames = await uploadImages(filesToUpload);

    const mappings: ImageMapping[] = files.map((file, i) => ({
      originalName: file.originalname,
      storedName: storedNames[i],
    }));

    res.json({ mappings });
  } catch (e: any) {
    console.error("Image upload failed:", e.response?.data || e.message);
    res.status(500).json({ error: "Image upload failed" });
  }
});

export default router;
