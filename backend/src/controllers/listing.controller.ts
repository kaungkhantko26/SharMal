import {
  Request,
  Response,
  NextFunction,
} from "express";

import { getUser } from "../services/auth.service";

import * as listingService from "../services/listing.service";

import {
  listingFilterSchema,
  listingIdSchema,
} from "../validators/listing.validator";

export async function getListings(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const filters = listingFilterSchema.parse(
      req.query
    );

    const paginated =
      filters.page !== undefined || filters.limit !== undefined;

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 24;

    const listings = await listingService.getListings(
      filters,
      paginated
        ? {
            skip: (page - 1) * limit,
            take: limit + 1,
          }
        : undefined
    );

    const data = paginated
      ? listings.slice(0, limit)
      : listings;

    // Public listing cards never include auth- or admin-specific fields.
    res.set(
      "Cache-Control",
      "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    );
    res.status(200).json({
      success: true,
      count: data.length,
      data,
      ...(paginated
        ? {
            pagination: {
              page,
              limit,
              hasMore: listings.length > limit,
            },
          }
        : {}),
    });
  } catch (error) {
    next(error);
  }
}

export async function getListingById(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const id = listingIdSchema.parse(
      req.params.id
    );

    const user = await getUser(req.headers.authorization?.replace(/^Bearer /, "") ?? "");
    res.set("Cache-Control", "private, no-store");
    const listing =
      await listingService.getListingById(id, Boolean(user));

    if (!listing) {
      res.status(404).json({
        success: false,
        message: "Listing not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: listing,
    });
  } catch (error) {
    next(error);
  }
}

export async function getTownships(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const townships =
      await listingService.getTownships();
    res.set(
      "Cache-Control",
      "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    );

    res.status(200).json({
      success: true,
      data: townships,
    });
  } catch (error) {
    next(error);
  }
}