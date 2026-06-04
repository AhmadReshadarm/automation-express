import axios, { AxiosInstance } from "axios";
import FormData from "form-data";
import { getValidAccessToken, refreshAccessToken } from "./authService";
import { ProductPayload } from "../types";

const BASE = process.env.BASE_API_URL!;

const api: AxiosInstance = axios.create({ baseURL: BASE });

api.interceptors.request.use(async (config) => {
  const token = await getValidAccessToken();
  config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      await refreshAccessToken();
      const token = await getValidAccessToken();
      originalRequest.headers.Authorization = `Bearer ${token}`;
      return api(originalRequest);
    }
    return Promise.reject(error);
  },
);

export const fetchCategories = async () => {
  const { data } = await api.get("/categories?offset=0&limit=200");
  return data.rows;
};

export const fetchTags = async () => {
  const { data } = await api.get("/tags/tags-only?offset=0&limit=100000");
  return data.rows;
};

export const fetchColors = async () => {
  const { data } = await api.get("/colors/only-colors?offset=0&limit=100000");
  return data.rows;
};

export const uploadImages = async (
  files: { buffer: Buffer; originalname: string }[],
) => {
  if (files.length === 0) return [];
  const form = new FormData();
  for (const file of files) {
    form.append("files", file.buffer, file.originalname);
  }
  const { data } = await api.post("/images", form, {
    headers: form.getHeaders(),
  });
  return data as string[];
};

export const createProduct = async (payload: ProductPayload) => {
  const { data } = await api.post("/products", payload);
  return data;
};
