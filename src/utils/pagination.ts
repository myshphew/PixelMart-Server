type Page = { page: number; limit: number };

export const skipFor = ({ page, limit }: Page) => (page - 1) * limit;

/** The shape every paginated route returns. */
export function toPage<T>(items: T[], total: number, { page, limit }: Page) {
  return { items, total, page, totalPages: Math.ceil(total / limit), limit };
}
