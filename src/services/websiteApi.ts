import axios from "axios";
import FormData from "form-data";

const BASE = process.env.BASE_API_URL!;

export const fetchCategories = async () => {
  const { data } = await axios.get(`${BASE}/categories?offset=0&limit=100000`);
  return data.rows;
};

export const fetchTags = async () => {
  const { data } = await axios.get(
    `${BASE}/tags/tags-only?offset=0&limit=100000`,
  );
  return data.rows;
};

export const fetchColors = async () => {
  const { data } = await axios.get(
    `${BASE}/colors/only-colors?offset=0&limit=100000`,
  );
  return data.rows;
};

export const uploadImage = async (fileBuffer: Buffer, fileName: string) => {
  const form = new FormData();
  form.append("image", fileBuffer, fileName);
  const { data } = await axios.post(`${BASE}/images`, form, {
    headers: form.getHeaders(),
  });
  // returns an array with the stored filename, e.g. ["3b305f21...webp"]
  return data[0] as string;
};
// ProductPayload
export const createProduct = async (payload: any) => {
  const { data } = await axios.post(`${BASE}/products`, payload);
  return data;
};
