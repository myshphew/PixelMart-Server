import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";

export const listOrdersQuery = z.object(pageFields);
export type ListOrdersQuery = z.infer<typeof listOrdersQuery>;

export const orderParams = z.object({ id: idSchema });
export const orderItemParams = z.object({ id: idSchema, productId: idSchema });
