import { recordAudit, type AuditActor } from "./audit.service";
import prisma from "../config/prisma";
import {
  CreateListingInput,
  UpdateListingInput,
} from "../validators/listing.validator";

const include = {
  township: true,
  photos: true,
} as const;

export async function getAdminListings(pagination?: { skip: number; take: number }) {
  return prisma.listing.findMany({
    where: { deletedAt: null },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(pagination ?? {}),
  });
}

export async function createAdminListing(input: CreateListingInput, actor: AuditActor) {
  const { photos, ...data } = input;

  return prisma.$transaction(async (tx) => {
    const township = await tx.township.findUnique({
      where: { id: data.townshipId },
    });

    if (!township) {
      return { status: 400 as const, message: "Township not found." };
    }

    if (data.contactConsent && !data.contactPhone) {
      return { status: 400 as const, message: "Contact phone is required for consent." };
    }

    if (data.informationStatus === "REVIEWED" && !data.lastCheckedAt) {
      return { status: 400 as const, message: "Last checked date is required." };
    }

    const listing = await tx.listing.create({
      data: {
        ...data,
        isSample: false,
        contactConsent: data.contactConsent ?? false,
        lastCheckedAt: data.lastCheckedAt
          ? new Date(data.lastCheckedAt)
          : null,
        photos: {
          create: (photos ?? []).map((url) => ({ url })),
        },
      },
      include,
    });

    await recordAudit(tx, actor, "LISTING_CREATE", "Listing", listing.id);
    return { status: 201 as const, data: listing };
  });
}

export async function updateAdminListing(
  id: number,
  input: UpdateListingInput,
  actor: AuditActor,
) {
  const { photos, ...data } = input;

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM "Listing" WHERE id = ${id} FOR UPDATE
    `;

    const existing = await tx.listing.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      return { status: 404 as const, message: "Listing not found." };
    }

    if (data.townshipId !== undefined) {
      const township = await tx.township.findUnique({
        where: { id: data.townshipId },
      });

      if (!township) {
        return { status: 400 as const, message: "Township not found." };
      }
    }

    const phone = data.contactPhone !== undefined
      ? data.contactPhone
      : existing.contactPhone;

    const phoneChanged = phone !== existing.contactPhone;

    const contactConsent = data.contactConsent ??
      (phoneChanged ? false : existing.contactConsent);

    if (contactConsent && !phone) {
      return { status: 400 as const, message: "Contact phone is required for consent." };
    }

    const lastCheckedAt = data.lastCheckedAt === undefined
      ? existing.lastCheckedAt
      : data.lastCheckedAt === null
        ? null
        : new Date(data.lastCheckedAt);

    const informationStatus =
      data.informationStatus ?? existing.informationStatus;

    if (informationStatus === "REVIEWED" && !lastCheckedAt) {
      return { status: 400 as const, message: "Last checked date is required." };
    }

    const listing = await tx.listing.update({
      where: { id },
      data: {
        ...data,
        contactConsent,
        lastCheckedAt,
        ...(photos !== undefined
          ? {
              photos: {
                deleteMany: {},
                create: photos.map((url) => ({ url })),
              },
            }
          : {}),
      },
      include,
    });

    await recordAudit(tx, actor, "LISTING_UPDATE", "Listing", listing.id);
    return { status: 200 as const, data: listing };
  });
}