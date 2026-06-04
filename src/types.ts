export interface Category {
  id: number;
  name: string;
  parameters?: Parameter[];
}

export interface Parameter {
  id: number;
  name: string;
}

export interface Tag {
  id: number;
  name: string;
}

export interface Color {
  id: number;
  name: string;
}

export interface ExcelRow {
  article: string;
  weight: string;
  dimensions: string;
  quantityPerBox: string;
  price: string;
  color?: string;
  groupId?: string;
  imagesIndices?: string;
}

export interface AIResponse {
  title: string;
  description: string;
  metaDescription: string;
  keywords: string;
}

export interface ProductPayload {
  name: string;
  url: string;
  desc: string;
  shortDesc: string;
  keywords: string;
  category: number;
  tags: number[];
  price: null;
  parameterProducts: { parameterId: number; value: string }[];
  productVariants: {
    price: string;
    artical: string;
    available: boolean;
    color: number;
    images: string;
  }[];
}

export interface ImageMapping {
  originalName: string;
  storedName: string;
}
