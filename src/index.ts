import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import configRoutes from "./routes/config";
import uploadRoutes from "./routes/upload";
import processRoutes from "./routes/process";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api/config", configRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/process", processRoutes);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
