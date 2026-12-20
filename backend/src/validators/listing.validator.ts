import { z } from "zod";

export const listingFilterSchema = z
  .object({
    q: z.string().trim().max(150).optional(),
    sort: z.enum(["low", "high"]).optional(),
    township: z.string().trim().min(1).max(100).optional(),
    ward: z.string().trim().min(1).max(100).optional(),
    page: z.coerce.number().int().positive().max(10000).optional(),
    limit: z.coerce.number().int().positive().max(50).optional(),

    minRent: z.coerce
      .number()
      .int()
      .nonnegative()
      .max(2147483647)
      .optional(),

    maxRent: z.coerce
      .number()
      .int()
      .nonnegative()
      .max(2147483647)
      .optional(),

    propertyType: z
      .enum(["ROOM", "APARTMENT", "HOUSE"])
      .optional(),

    status: z
      .enum([
        "AVAILABLE",
        "RENTED",
        "PENDING_CONFIRMATION",
      ])
      .optional(),
  })
  .refine(
    (data) =>
      data.minRent === undefined ||
      data.maxRent === undefined ||
      data.minRent <= data.maxRent,
    {
      message: "minRent cannot exceed maxRent",
    }
  );

export const listingIdSchema = z.coerce
  .number()
  .int()
  .positive()
  .max(2147483647);

export type ListingFilters = z.infer<
  typeof listingFilterSchema
>;

const nullableText = (max: number) =>
  z.string().trim().min(1).max(max).nullable();

const money = z.number().int().nonnegative().max(2147483647);

const httpsUrl = z.string().trim().max(2048).url().refine(
  (value) => value.startsWith("https://"),
  { message: "An HTTPS URL is required" }
);

const listingWriteSchema = z.strictObject({
  title: z.string().trim().min(1).max(150),
  description: nullableText(3000).optional(),
  townshipId: z.number().int().positive().max(2147483647),
  ward: z.string().trim().min(1).max(100),
  address: nullableText(300).optional(),
  propertyType: z.enum(["ROOM", "APARTMENT", "HOUSE"]),
  monthlyRent: money,
  deposit: money.nullable().optional(),
  additionalFees: nullableText(1000).optional(),
  bedrooms: z.number().int().nonnegative().max(100).nullable().optional(),
  facilities: z.array(z.string().trim().min(1).max(100)).max(30),
  rentalConditions: nullableText(1000).optional(),
  contactPhone: z.string().trim().regex(/^\+?[0-9 -]{6,20}$/).nullable().optional(),
  contactConsent: z.boolean().optional(),
  googleMapsUrl: httpsUrl.nullable().optional(),
  nearestBusStop: nullableText(150).optional(),
  status: z.enum([
    "AVAILABLE",
    "RENTED",
    "PENDING_CONFIRMATION",
  ]).optional(),
  informationStatus: z.enum([
    "REVIEWED",
    "UNCONFIRMED",
  ]).optional(),
  lastCheckedAt: z.iso.datetime({ offset: true })
    .refine(
      (value) => Date.parse(value) <= Date.now(),
      { message: "Last checked date cannot be in the future" }
    )
    .nullable()
    .optional(),
  photos: z.array(httpsUrl).max(10).optional(),
});

export const createListingSchema = listingWriteSchema;

export const updateListingSchema = listingWriteSchema
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field is required" }
  );

export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
