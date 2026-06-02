import { Router } from "express";
import multer from "multer";
import { uploadImage } from "../services/websiteApi";

const upload = multer({ storage: multer.memoryStorage() });
const router = Router();

router.post("/images", upload.array("images", 100), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[];
    const results: string[] = [];
    for (const file of files) {
      const filename = await uploadImage(file.buffer, file.originalname);
      results.push(filename);
    }
    res.json({ filenames: results });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Image upload failed" });
  }
});

export default router;
