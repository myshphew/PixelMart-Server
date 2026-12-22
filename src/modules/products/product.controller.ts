import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import {
  changeProductStatus,
  deleteProduct,
  listAdminProducts,
} from "./product.service.js";
import { createProduct } from "./seller-product.service.js";
import {
  listAdminProductsQuery,
  productBody,
  productParams,
  productStatusBody,
} from "./product.validation.js";

/** GET /api/products/admin (admin): products in every status */
export const getAdminProducts: RequestHandler = async (req, res) => {
  res.json(await listAdminProducts(parse(listAdminProductsQuery, req.query)));
};

/** PATCH /api/products/:id/status (admin) */
export const patchProductStatus: RequestHandler = async (req, res) => {
  const { id } = parse(productParams, req.params);
  res.json(await changeProductStatus(id, parse(productStatusBody, req.body)));
};

/** DELETE /api/products/:id (admin) */
export const removeProduct: RequestHandler = async (req, res) => {
  await deleteProduct(parse(productParams, req.params).id);
  res.status(204).end();
};

/** POST /api/products (seller) */
export const postProduct: RequestHandler = async (req, res) => {
  const input = parse(productBody, req.body);
  res.status(201).json(await createProduct(getUser(req), input));
};
