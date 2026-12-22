import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import {
  changeProductStatus,
  deleteProduct,
  listAdminProducts,
} from "./product.service.js";
import {
  createProduct,
  getSellerProduct,
  listSellerProducts,
  removeSellerProduct,
  updateProduct,
} from "./seller-product.service.js";
import {
  listAdminProductsQuery,
  listSellerProductsQuery,
  productBody,
  productParams,
  productStatusBody,
  productUpdateBody,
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

/** DELETE /api/products/:id (admin, or the product's seller) */
export const removeProduct: RequestHandler = async (req, res) => {
  const { id } = parse(productParams, req.params);
  const user = getUser(req);
  if (user.role === "seller") {
    res.json(await removeSellerProduct(user._id, id));
    return;
  }
  await deleteProduct(id);
  res.status(204).end();
};

/** POST /api/products (seller) */
export const postProduct: RequestHandler = async (req, res) => {
  const input = parse(productBody, req.body);
  res.status(201).json(await createProduct(getUser(req), input));
};

/** GET /api/products/mine (seller) */
export const getMyProducts: RequestHandler = async (req, res) => {
  const query = parse(listSellerProductsQuery, req.query);
  res.json(await listSellerProducts(getUser(req)._id, query));
};

/** GET /api/products/mine/:id (seller) */
export const getMyProduct: RequestHandler = async (req, res) => {
  const { id } = parse(productParams, req.params);
  res.json(await getSellerProduct(getUser(req)._id, id));
};

/** PATCH /api/products/:id (seller) */
export const patchProduct: RequestHandler = async (req, res) => {
  const { id } = parse(productParams, req.params);
  const input = parse(productUpdateBody, req.body);
  res.json(await updateProduct(getUser(req)._id, id, input));
};
