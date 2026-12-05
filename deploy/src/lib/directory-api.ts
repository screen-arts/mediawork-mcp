import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { APP_API_URL, bust, DIRECTORY_CACHE_TAG, getJson } from "@/lib/fetch";

/**
 * The product app's public directory API. Response types are mirrored here rather than imported —
 * this is a separate deployable talking to a published contract over HTTP, exactly as www/deploy
 * does.
 *
 * Cached for hours: the app deliberately sends `no-store` so the consumer owns caching, and without
 * one every agent question would be a cold database hit. www gets active invalidation pushes from
 * the app and so can cache for days; we get none, so the TTL is the whole mechanism.
 */

export type PlaceType = "CITY" | "STATE" | "COUNTRY";

export type DirectoryImage = { url: string; width: number; height: number } | null;

export type FacilityCard = {
    uuid: string;
    facilitySlug: string;
    companySlug: string;
    displayName: string;
    facilityName: string | null;
    companyName: string | null;
    description: string | null;
    cityName: string | null;
    stateName: string | null;
    countryName: string | null;
    logo: DirectoryImage;
    isPromoted: boolean;
    serviceNames: string[];
};

export type ServiceNode = { uuid: string; name: string; children: ServiceNode[] };

/** A transcoded show reel (MP4) or audio sample (M4A) on the uploads CDN. */
export type ProfileMedia = {
    uuid: string;
    name: string | null;
    url: string;
    posterUrl: string | null;
    durationMs: number | null;
    width: number | null;
    height: number | null;
};

export type FacilityProfile = FacilityCard & {
    banner: DirectoryImage;
    latitude: number | null;
    longitude: number | null;
    companyDomain: string | null;
    numEditSuitesOnline: number | null;
    numEditSuitesOffline: number | null;
    services: { uuid: string; name: string }[];
    /** Absent from app releases that predate them. */
    serviceTree?: ServiceNode[];
    titles?: { uuid: string; name: string; year: number | null; poster: string | null }[];
    webUrl?: string | null;
    productionTypes: string[];
    addresses: {
        uuid: string;
        name: string | null;
        address: string;
        cityName: string;
        state: string;
        postalCode: string;
        countryName: string;
        webUrls?: { name: string | null; url: string }[];
    }[];
    spaces: { uuid: string; name: string; description: string; seatingCapacity: number; image: DirectoryImage }[];
    equipment: {
        uuid: string;
        name: string;
        makeName: string | null;
        modelName: string;
        modelType: string | null;
        quantity: number | null;
        image: DirectoryImage;
    }[];
    people: {
        uuid: string;
        name: string;
        title: string;
        imdbId: string | null;
        avatar: DirectoryImage;
        services: string[];
        /** Language pairs ("English → French") by service. Absent from app releases that predate it. */
        languages?: { serviceUuid?: string; service: string; languages: string[] }[];
        /** Absent from app releases that predate them. */
        reels?: ProfileMedia[];
        audioSamples?: ProfileMedia[];
    }[];
    /** The facility's own show reels. Absent from app releases that predate them. */
    reels?: ProfileMedia[];
    /** Absent from app releases that predate it. */
    accreditations?: { uuid: string; name: string; slug: string; logo: DirectoryImage }[];
    /**
     * A freelancer's facility sharing one person's free/busy for booking requests. The busy times
     * themselves go only to signed-in app users, never through /api/www. Absent from app releases
     * that predate it.
     */
    availabilityShared?: boolean;
};

export type Place = {
    type: PlaceType;
    slug: string;
    name: string;
    numFacilities: number;
    parentType: PlaceType | null;
    parentSlug: string | null;
};

/** `depth` (absent from older app releases) indents a service under its parent, in depth-first order. */
export type Service = { uuid: string; name: string; depth?: number };

export type DirectoryList = { facilities: FacilityCard[]; hasMore: boolean };

/** The app's `type` filter: freelance creatives, every other vendor, or both. */
export const DIRECTORY_COMPANY_TYPES = ["all", "freelancers", "facilities"] as const;

export type DirectoryCompanyType = (typeof DIRECTORY_COMPANY_TYPES)[number];

/**
 * The app's `production` filter: slugs of its `ProductionType` enum. Several match vendors listing
 * any of them; the app ignores values it doesn't know, and releases before the filter ignore it.
 */
export const DIRECTORY_PRODUCTION_TYPES = [
    "feature",
    "series",
    "commercial",
    "short",
    "promo",
    "music-video",
    "video-game",
] as const;

export type DirectoryProductionType = (typeof DIRECTORY_PRODUCTION_TYPES)[number];

/** The app fixes the directory page size; mirrored here so tools can report the next offset. */
export const DIRECTORY_PAGE_SIZE = 24;

export async function searchFacilities(options: {
    query?: string;
    placeSlug?: string;
    serviceUuid?: string;
    companyType?: DirectoryCompanyType;
    productionTypes?: readonly DirectoryProductionType[];
    offset?: number;
}): Promise<DirectoryList> {
    "use cache";
    cacheLife("hours");
    cacheTag(DIRECTORY_CACHE_TAG);

    const params = new URLSearchParams();

    if (options.query) params.set("q", options.query);
    if (options.placeSlug) params.set("place", options.placeSlug);
    if (options.serviceUuid) params.set("service", options.serviceUuid);
    if (options.companyType && options.companyType !== "all") params.set("type", options.companyType);
    for (const productionType of new Set(options.productionTypes)) params.append("production", productionType);
    if (options.offset) params.set("offset", String(options.offset));

    return getJson<DirectoryList>(`${APP_API_URL}/api/www/directory/facilities?${params}&${bust()}`);
}

export async function getFacility(
    companySlug: string,
    facilitySlug: string,
    locale?: string,
): Promise<FacilityProfile | null> {
    "use cache";
    cacheLife("hours");
    cacheTag(DIRECTORY_CACHE_TAG);

    // An app deployment from before equipment was published by model sends no `equipment` field.
    const body = await getJson<{ profile: Omit<FacilityProfile, "equipment"> & Partial<FacilityProfile> }>(
        `${APP_API_URL}/api/www/directory/facility/${encodeURIComponent(companySlug)}/${encodeURIComponent(facilitySlug)}?${locale ? `locale=${encodeURIComponent(locale)}&` : ""}${bust()}`,
        { allowNotFound: true },
    );

    return body?.profile ? { ...body.profile, equipment: body.profile.equipment ?? [] } : null;
}

export async function getPlaces(): Promise<Place[]> {
    "use cache";
    cacheLife("hours");
    cacheTag(DIRECTORY_CACHE_TAG);

    return (await getJson<{ places: Place[] }>(`${APP_API_URL}/api/www/directory/places?${bust()}`)).places;
}

/**
 * The service taxonomy that `searchFacilities`'s `serviceUuid` filters on.
 *
 * Tolerates a 404: this endpoint ships with a later app release than the one currently deployed, and
 * an empty list degrades the service filter rather than taking every directory tool down with it.
 */
export async function getServices(locale?: string): Promise<Service[]> {
    "use cache";
    cacheLife("hours");
    cacheTag(DIRECTORY_CACHE_TAG);

    const localeParam = locale ? `locale=${encodeURIComponent(locale)}&` : "";

    const body = await getJson<{ services: Service[] }>(
        `${APP_API_URL}/api/www/directory/services?${localeParam}${bust()}`,
        { allowNotFound: true },
    );

    return body?.services ?? [];
}
