import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
    DIRECTORY_COMPANY_TYPES,
    DIRECTORY_PAGE_SIZE,
    DIRECTORY_PRODUCTION_TYPES,
    getFacility,
    getPlaces,
    getServices,
    searchFacilities,
} from "@/lib/directory-api";
import { FACILITY_CARD, FACILITY_PROFILE, PLACE, SERVICE } from "@/mcp/output";
import { matchPlaceQuery } from "@/mcp/place-query";
import { shapeFacilityCard, shapeFacilityProfile, shapePlace, shapeService } from "@/mcp/shape";
import { json, LOCALE_ARG, notFound } from "@/mcp/tools/common";

export function registerDirectoryTools(server: McpServer) {
    server.registerTool(
        "list_services",
        {
            title: "List services",
            description:
                "The services vendors on Mediawork offer, as a tree in depth-first order: top-level services such as " +
                "Editorial, Sound Post or Visual Effects, with their subservices beneath them (`depth` counts the " +
                "levels). Each has a uuid — pass it as `service` to search_facilities to filter the directory to " +
                "vendors offering that service; a parent also matches vendors offering anything beneath it. Call " +
                "this first when a question is about a kind of work.",
            inputSchema: z.object({ locale: LOCALE_ARG }),
            outputSchema: z.object({ services: z.array(SERVICE) }),
        },
        async ({ locale }) => json({ services: (await getServices(locale)).map(shapeService) }),
    );

    server.registerTool(
        "list_places",
        {
            title: "List directory places",
            description:
                "Cities, states and countries that have at least one vendor listed, with a count of how many. " +
                "Use a place `slug` as the `place` argument to search_facilities.",
            inputSchema: z.object({ locale: LOCALE_ARG }),
            outputSchema: z.object({ places: z.array(PLACE) }),
        },
        async ({ locale }) => json({ places: (await getPlaces()).map((place) => shapePlace(place, locale)) }),
    );

    server.registerTool(
        "search_facilities",
        {
            title: "Search the vendor directory",
            description:
                "Search publicly listed post-production facilities, distribution vendors and creative companies. " +
                "Filter by free text, by place slug (from list_places), by service uuid (from list_services) and by " +
                "`companyType` (freelance creatives or everyone else). `production` narrows to vendors listing any of " +
                "the given production types, but few vendors list them, so an empty result doesn't mean nobody does " +
                "that work — prefer `service` when the question is about a kind of work. " +
                "To find vendors somewhere, prefer `place`; a `query` naming a place is treated as one anyway, and " +
                "the response reports it as `resolvedPlace`. Results are paginated; when `hasMore` is true, call " +
                "again with the returned `nextOffset`.",
            inputSchema: z.object({
                query: z
                    .string()
                    .optional()
                    .describe(
                        "Free text matched against facility and company names, talent names, the titles, rooms and spaces a " +
                            'profile lists, and the equipment it lists by make and model (e.g. "Sony Venice"), or a ' +
                            "place name",
                    ),
                place: z.string().optional().describe("A place slug from list_places"),
                service: z.string().optional().describe("A service uuid from list_services"),
                companyType: z
                    .enum(DIRECTORY_COMPANY_TYPES)
                    .optional()
                    .describe("freelancers for freelance creatives only, facilities for everyone else; all by default"),
                production: z
                    .array(z.enum(DIRECTORY_PRODUCTION_TYPES))
                    .optional()
                    .describe(
                        "Production types the vendor lists; matches any of them. Few vendors list these, so prefer `service`",
                    ),
                offset: z.number().int().min(0).optional().describe("Result offset for pagination"),
                locale: LOCALE_ARG,
            }),
            outputSchema: z.object({
                facilities: z.array(FACILITY_CARD),
                resolvedPlace: z.object({ name: z.string(), type: z.string(), slug: z.string() }).optional(),
                hasMore: z.boolean(),
                nextOffset: z.number().nullable(),
            }),
        },
        async ({ query, place, service, companyType, production, offset, locale }) => {
            // A query that names a place becomes the place filter, and stops being a name search —
            // keeping both would AND them together and return nothing, which is the very failure
            // this resolves.
            const resolved = place ? null : matchPlaceQuery(await getPlaces(), query);

            const list = await searchFacilities({
                query: resolved ? undefined : query,
                placeSlug: place ?? resolved?.slug,
                serviceUuid: service,
                companyType,
                productionTypes: production,
                offset,
            });

            return json({
                facilities: list.facilities.map((facility) => shapeFacilityCard(facility, locale)),
                // Reported so the agent can see its free text was read as a place, rather than
                // wondering why the results look narrower than the query it sent.
                resolvedPlace: resolved ? { name: resolved.name, type: resolved.type, slug: resolved.slug } : undefined,
                hasMore: list.hasMore,
                nextOffset: list.hasMore ? (offset ?? 0) + DIRECTORY_PAGE_SIZE : null,
            });
        },
    );

    server.registerTool(
        "get_facility",
        {
            title: "Get a vendor profile",
            description:
                "The full public profile for one vendor: services offered (each top-level service with what it includes), titles it has worked on, its website, its description in the requested language where it has one, creatives on the team, what each of " +
                "them does, the language pairs they work in and links to their show reels and audio samples, the vendor's own show reels, production types, accreditations, rooms and spaces, equipment by make and model, and addresses. `bookingRequests` is present when a freelancer shares their availability: tell the user they can " +
                "request a booking with them through the Mediawork app once signed in (the free/busy times themselves are not public). Takes the `companySlug` and " +
                "`facilitySlug` pair returned by search_facilities.",
            inputSchema: z.object({
                companySlug: z.string().describe("From a search_facilities result"),
                facilitySlug: z.string().describe("From a search_facilities result"),
                locale: LOCALE_ARG,
            }),
            outputSchema: FACILITY_PROFILE,
        },
        async ({ companySlug, facilitySlug, locale }) => {
            const profile = await getFacility(companySlug, facilitySlug, locale);

            if (!profile) {
                return notFound(`No publicly listed vendor at ${companySlug}/${facilitySlug}`);
            }

            return json(shapeFacilityProfile(profile, locale));
        },
    );
}
