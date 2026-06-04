import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import configRoutes from "./routes/config";
import uploadRoutes from "./routes/upload";
import previewRoutes from "./routes/preview";
import confirmRoutes from "./routes/confirm";
import regenRoutes from "./routes/regen";
import { getValidAccessToken } from "./services/authService";

const app = express();
app.use(cors());
app.use(express.json({ limit: "50mb" })); // ← increased limit

app.use("/api/config", configRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/preview", previewRoutes);
app.use("/api/confirm", confirmRoutes);
app.use("/api/regen", regenRoutes);

getValidAccessToken().catch((err) => {
  console.error("Initial auth failed:", err.message);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
