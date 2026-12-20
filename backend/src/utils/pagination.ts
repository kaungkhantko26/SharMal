import { z } from "zod";

export const LIST_PAGE_DEFAULT = 24;
export const LIST_PAGE_MAX = 50;
export const LIST_PAGE_LIMIT = 10000;
// Unpaginated callers keep the original `{ data }` shape, with a safety cap.
export const UNPAGINATED_LIST_CAP = 100;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(LIST_PAGE_LIMIT).optional(),
  limit: z.coerce.number().int().positive().max(LIST_PAGE_MAX).optional(),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export function readPagination(query: PaginationQuery) {
  const paginated = query.page !== undefined || query.limit !== undefined;
  const page = query.page ?? 1;
  const limit = query.limit ?? LIST_PAGE_DEFAULT;
  return {
    paginated,
    page,
    limit,
    skip: paginated ? (page - 1) * limit : 0,
    take: paginated ? limit + 1 : UNPAGINATED_LIST_CAP,
  };
}

export function paginatedBody<T>(
  rows: T[],
  pagination: ReturnType<typeof readPagination>,
) {
  const data = pagination.paginated ? rows.slice(0, pagination.limit) : rows;
  return {
    success: true as const,
    count: data.length,
    data,
    ...(pagination.paginated
      ? {
          pagination: {
            page: pagination.page,
            limit: pagination.limit,
            hasMore: rows.length > pagination.limit,
          },
        }
      : {}),
  };
}
