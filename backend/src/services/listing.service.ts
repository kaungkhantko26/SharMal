import { Prisma } from "@prisma/client";
import prisma from "../config/prisma";
import { UNPAGINATED_LIST_CAP } from "../utils/pagination";
import { ListingFilters } from "../validators/listing.validator";
import {
  getLocalDemoListingById,
  getLocalDemoListings,
  getLocalDemoTownships,
  isLocalDemoMode,
} from "./local-demo.service";

const listingInclude = {
  township: true,
  photos: true,
} as const;

type ListingWithRelations =
  Prisma.ListingGetPayload<{
    include: typeof listingInclude;
  }>;

function toPublicListing(
  listing: ListingWithRelations,
  includeContact = false
) {
  // Explicit allowlist: adding an internal database field cannot expand this response.
  return {
    id: listing.id, title: listing.title, description: listing.description,
    township: listing.township && { id: listing.township.id, name: listing.township.name, coverage: listing.township.coverage },
    ward: listing.ward, address: listing.address, propertyType: listing.propertyType,
    monthlyRent: listing.monthlyRent, deposit: listing.deposit, additionalFees: listing.additionalFees,
    bedrooms: listing.bedrooms, facilities: listing.facilities, rentalConditions: listing.rentalConditions,
    googleMapsUrl: listing.googleMapsUrl, nearestBusStop: listing.nearestBusStop,
    status: listing.status, informationStatus: listing.informationStatus, lastCheckedAt: listing.lastCheckedAt,
    isSample: listing.isSample, createdAt: listing.createdAt, updatedAt: listing.updatedAt,
    photos: listing.photos?.map(photo => ({ id: photo.id, url: photo.url })),
    contactPhone: includeContact && listing.contactConsent ? listing.contactPhone : null,
  };
}

export async function getListings(
  filters: ListingFilters,
  pagination?: { skip: number; take: number }
) {
  if (isLocalDemoMode()) {
    const listings = getLocalDemoListings(filters).sort((a, b) =>
      filters.sort === "low" ? a.monthlyRent - b.monthlyRent || b.id - a.id :
      filters.sort === "high" ? b.monthlyRent - a.monthlyRent || b.id - a.id : b.id - a.id);
    return listings.slice(pagination?.skip ?? 0, (pagination?.skip ?? 0) + (pagination?.take ?? UNPAGINATED_LIST_CAP));
  }

  const where: Prisma.ListingWhereInput = {
    deletedAt: null,
  };

  if (process.env.SHOW_SAMPLE_LISTINGS !== "true") {
    where.isSample = false;
  }

  if (filters.q) {
    where.OR = [
      { title: { contains: filters.q, mode: "insensitive" } },
      { ward: { contains: filters.q, mode: "insensitive" } },
      { township: { name: { contains: filters.q, mode: "insensitive" } } },
    ];
  }

  if (filters.township) {
    where.township = {
      name: {
        equals: filters.township,
        mode: "insensitive",
      },
    };
  }

  if (filters.ward) {
    where.ward = {
      equals: filters.ward,
      mode: "insensitive",
    };
  }

  if (filters.propertyType) {
    where.propertyType = filters.propertyType;
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (
    filters.minRent !== undefined ||
    filters.maxRent !== undefined
  ) {
    where.monthlyRent = {
      gte: filters.minRent,
      lte: filters.maxRent,
    };
  }

  const listings = await prisma.listing.findMany({
    where,
    include: listingInclude,
    orderBy: filters.sort === "low" || filters.sort === "high"
      ? [{ monthlyRent: filters.sort === "low" ? "asc" : "desc" }, { id: "desc" }]
      : [{ createdAt: "desc" }, { id: "desc" }],
    ...(pagination ?? { skip: 0, take: UNPAGINATED_LIST_CAP }),
  });

  return listings.map(listing => toPublicListing(listing));
}

export async function getListingById(id: number, includeContact = false) {
  if (isLocalDemoMode()) return getLocalDemoListingById(id);

  const listing = await prisma.listing.findFirst({
    where: {
      id,
      deletedAt: null,
      ...(process.env.SHOW_SAMPLE_LISTINGS !== "true"
        ? { isSample: false }
        : {}),
    },
    include: listingInclude,
  });

  return listing ? toPublicListing(listing, includeContact) : null;
}

export async function getTownships() {
  if (isLocalDemoMode()) return getLocalDemoTownships();

  return prisma.township.findMany({
    orderBy: { name: "asc" },
  });
}