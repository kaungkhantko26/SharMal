import type { ListingFilters } from "../validators/listing.validator";

export function isLocalDemoMode() {
  return process.env.SHARMAL_DEMO_MODE === "true"
    && !process.env.VERCEL
    && process.env.NODE_ENV !== "production";
}

const townships = [
  { id: 1, name: "Kamayut", coverage: "AVAILABLE" as const },
  { id: 2, name: "Hlaing", coverage: "AVAILABLE" as const },
];

const listings = [
  {
    id: 1,
    title: "Apartment near Hledan",
    township: townships[0],
    ward: "Ward 1",
    propertyType: "APARTMENT" as const,
    monthlyRent: 250000,
    status: "AVAILABLE" as const,
    informationStatus: "UNCONFIRMED" as const,
  },
  {
    id: 2,
    title: "Room near campus",
    township: townships[0],
    ward: "Ward 1",
    propertyType: "ROOM" as const,
    monthlyRent: 150000,
    status: "PENDING_CONFIRMATION" as const,
    informationStatus: "UNCONFIRMED" as const,
  },
  {
    id: 3,
    title: "Studio near Insein Road",
    township: townships[1],
    ward: "Ward 1",
    propertyType: "APARTMENT" as const,
    monthlyRent: 250000,
    status: "AVAILABLE" as const,
    informationStatus: "UNCONFIRMED" as const,
  },
  {
    id: 4,
    title: "Room in Hlaing",
    township: townships[1],
    ward: "Ward 1",
    propertyType: "ROOM" as const,
    monthlyRent: 150000,
    status: "PENDING_CONFIRMATION" as const,
    informationStatus: "UNCONFIRMED" as const,
  },
].map((listing) => ({
  ...listing,
  description: null,
  address: null,
  deposit: null,
  additionalFees: null,
  bedrooms: null,
  facilities: [],
  rentalConditions: null,
  contactPhone: null,
  contactConsent: false,
  googleMapsUrl: null,
  nearestBusStop: null,
  lastCheckedAt: null,
  photos: [],
}));

export function getLocalDemoListings(filters: ListingFilters = {}) {
  return listings.filter((listing) =>
    (!filters.q || `${listing.title} ${listing.township.name} ${listing.ward}`.toLowerCase().includes(filters.q.toLowerCase()))
    && (!filters.township || listing.township.name.toLowerCase() === filters.township.toLowerCase())
    && (!filters.ward || listing.ward.toLowerCase() === filters.ward.toLowerCase())
    && (!filters.propertyType || listing.propertyType === filters.propertyType)
    && (!filters.status || listing.status === filters.status)
    && (filters.minRent === undefined || listing.monthlyRent >= filters.minRent)
    && (filters.maxRent === undefined || listing.monthlyRent <= filters.maxRent),
  );
}

export function getLocalDemoListingById(id: number) {
  return listings.find((listing) => listing.id === id) ?? null;
}

export function getLocalDemoTownships() {
  return townships;
}

export function getLocalDemoAssistantListings() {
  return listings.map((listing) => ({
    id: listing.id,
    title: listing.title,
    township: { name: listing.township.name },
    ward: listing.ward,
    propertyType: listing.propertyType,
    monthlyRent: listing.monthlyRent,
    deposit: listing.deposit,
    bedrooms: listing.bedrooms,
    facilities: listing.facilities,
    nearestBusStop: listing.nearestBusStop,
    status: listing.status,
    informationStatus: listing.informationStatus,
    lastCheckedAt: listing.lastCheckedAt,
  }));
}
