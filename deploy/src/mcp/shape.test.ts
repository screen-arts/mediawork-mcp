import { describe, expect, it } from "vitest";
import type { BlogPost, FaqCategory, Product } from "@/lib/content-api";
import type { FacilityCard, FacilityProfile } from "@/lib/directory-api";
import { BLOG_POST, FACILITY_CARD, FACILITY_PROFILE, FAQ, PLAN, PLAN_COMPARISON } from "@/mcp/output";
import {
    BOOKING_REQUESTS,
    shapeBlogPost,
    shapeComparison,
    shapeFacilityCard,
    shapeFacilityProfile,
    shapeFaq,
    shapeProducts,
} from "@/mcp/shape";

const card: FacilityCard = {
    uuid: "facility-uuid",
    facilitySlug: "bangkok",
    companySlug: "awesome-post",
    displayName: "Awesome Post — Bangkok",
    facilityName: "Bangkok",
    companyName: "Awesome Post",
    description: "Picture and sound finishing.",
    cityName: "Bangkok",
    stateName: null,
    countryName: "Thailand",
    logo: { url: "https://uploads.mediawork.io/logo.webp", width: 512, height: 512 },
    isPromoted: true,
    serviceNames: ["Editorial", "Sound Post"],
};

const profile: FacilityProfile = {
    ...card,
    banner: null,
    latitude: 13.7,
    longitude: 100.5,
    companyDomain: "awesomepost.example",
    numEditSuitesOnline: 4,
    numEditSuitesOffline: null,
    services: [{ uuid: "service-uuid", name: "Editorial" }],
    productionTypes: ["Feature", "Series"],
    addresses: [],
    spaces: [
        {
            uuid: "space-uuid",
            name: "Suite 1",
            description: "Grading theatre",
            seatingCapacity: 6,
            image: { url: "https://uploads.mediawork.io/suite.webp", width: 1200, height: 800 },
        },
    ],
    equipment: [
        {
            uuid: "equipment-uuid",
            name: "Camera package",
            makeName: "Sony",
            modelName: "FX6",
            modelType: "CAMERA",
            quantity: 3,
            image: null,
        },
    ],
    people: [
        {
            uuid: "person-uuid",
            name: "Alex Rivera",
            title: "Colourist",
            imdbId: "nm1234567",
            avatar: { url: "https://uploads.mediawork.io/alex.webp", width: 256, height: 256 },
            services: ["Picture Post"],
            languages: [
                { serviceUuid: "sub-uuid", service: "Subtitling", languages: ["English → French", "English → German"] },
            ],
        },
    ],
    accreditations: [
        {
            uuid: "accreditation-uuid",
            name: "Netflix Post Partner",
            slug: "netflix-post-partner",
            logo: { url: "https://uploads.mediawork.io/netflix.webp", width: 400, height: 160 },
        },
    ],
};

describe("shapeFacilityCard", () => {
    it("carries a canonical url and flattens the logo to a single string", () => {
        const shaped = shapeFacilityCard(card);

        expect(shaped.url).toBe("https://www.mediawork.io/directory/awesome-post/bangkok");
        expect(shaped.logo).toBe("https://uploads.mediawork.io/logo.webp");
        expect(shaped.name).toBe("Awesome Post — Bangkok");
    });

    // Null and empty values are dropped rather than serialised, so trimmed fields cost no tokens.
    it("drops empty fields", () => {
        const shaped = shapeFacilityCard({ ...card, stateName: null, serviceNames: [], description: null });

        expect(shaped).not.toHaveProperty("state");
        expect(shaped).not.toHaveProperty("services");
        expect(shaped).not.toHaveProperty("description");
        expect(shaped).toHaveProperty("country", "Thailand");
    });

    it("localises the url", () => {
        expect(shapeFacilityCard(card, "fr").url).toBe("https://www.mediawork.io/fr/directory/awesome-post/bangkok");
    });
});

describe("shapeFacilityProfile", () => {
    it("exposes the creatives with what each of them does", () => {
        const shaped = shapeFacilityProfile(profile);

        expect(shaped.creatives).toEqual([
            {
                name: "Alex Rivera",
                title: "Colourist",
                services: ["Picture Post"],
                languages: ["Subtitling: English → French, English → German"],
                imdbId: "nm1234567",
            },
        ]);
    });

    it("keeps the card fields and adds the profile-only ones", () => {
        const shaped = shapeFacilityProfile(profile);

        expect(shaped.url).toBe("https://www.mediawork.io/directory/awesome-post/bangkok");
        expect(shaped.website).toBe("awesomepost.example");
        expect(shaped.productionTypes).toEqual(["Feature", "Series"]);
        expect(shaped.editSuites).toEqual({ online: 4 });
        expect(shaped.spaces).toEqual([{ name: "Suite 1", description: "Grading theatre", seatingCapacity: 6 }]);
        expect(shaped.equipment).toEqual([
            { name: "Camera package", make: "Sony", model: "FX6", type: "CAMERA", quantity: 3 },
        ]);
        // An empty collection is dropped entirely rather than shipped as [].
        expect(shaped).not.toHaveProperty("addresses");
    });

    it("lists accreditations by name, and tolerates an app that does not send them", () => {
        expect(shapeFacilityProfile(profile).accreditations).toEqual(["Netflix Post Partner"]);
        expect(shapeFacilityProfile({ ...profile, accreditations: undefined })).not.toHaveProperty("accreditations");
        expect(shapeFacilityProfile({ ...profile, accreditations: [] })).not.toHaveProperty("accreditations");
    });

    it("links show reels and audio samples with their length, and tolerates an app that does not send them", () => {
        const reel = {
            uuid: "r1",
            name: "Grading reel",
            url: "https://uploads.mediawork.io/prod/media/r1/reel.mp4",
            posterUrl: null,
            durationMs: 92_400,
            width: 1920,
            height: 1080,
        };
        const sample = {
            ...reel,
            uuid: "a1",
            name: null,
            url: "https://uploads.mediawork.io/prod/media/a1/sample.m4a",
        };
        const shaped = shapeFacilityProfile({
            ...profile,
            reels: [reel],
            people: profile.people.map((person) => ({ ...person, reels: [reel], audioSamples: [sample] })),
        });

        expect(shaped.showReels).toEqual([{ name: "Grading reel", url: reel.url, durationSeconds: 92 }]);
        expect(shaped.creatives?.[0]).toMatchObject({
            showReels: [{ name: "Grading reel", url: reel.url, durationSeconds: 92 }],
            audioSamples: [{ url: sample.url, durationSeconds: 92 }],
        });
        expect(shapeFacilityProfile(profile)).not.toHaveProperty("showReels");
    });

    it("says when a freelancer takes booking requests, and says nothing otherwise", () => {
        expect(shapeFacilityProfile({ ...profile, availabilityShared: true }).bookingRequests).toBe(BOOKING_REQUESTS);
        expect(shapeFacilityProfile({ ...profile, availabilityShared: false })).not.toHaveProperty("bookingRequests");
        expect(shapeFacilityProfile({ ...profile, availabilityShared: undefined })).not.toHaveProperty(
            "bookingRequests",
        );
    });

    it("drops the edit suite counts when neither is known", () => {
        const shaped = shapeFacilityProfile({ ...profile, numEditSuitesOnline: null, numEditSuitesOffline: null });

        expect(shaped).not.toHaveProperty("editSuites");
    });
});

const faq: FaqCategory[] = [
    {
        slug: "getting-started",
        title: "Getting started",
        items: [
            { uuid: "a", q: "How do I invite a vendor?", a: "Open the tender and choose facilities." },
            { uuid: "b", q: "What is a tender?", a: "A request for quotes sent to vendors." },
        ],
    },
    {
        slug: "billing",
        title: "Billing",
        items: [{ uuid: "c", q: "Can I change plan?", a: "Yes, at any time from the billing page." }],
    },
];

describe("shapeFaq", () => {
    // The whole FAQ body would crowd out everything else in a context window, so an unqualified
    // call returns the questions and lets the model choose what to search for.
    it("returns questions only when there is no query", () => {
        const shaped = shapeFaq(faq, undefined);

        expect(shaped).toHaveLength(2);
        expect(shaped[0].items).toEqual([{ q: "How do I invite a vendor?" }, { q: "What is a tender?" }]);
    });

    it("returns answers for matching questions", () => {
        const shaped = shapeFaq(faq, "tender");

        expect(shaped).toHaveLength(1);
        expect(shaped[0].category).toBe("Getting started");
        expect(shaped[0].items).toEqual([
            { q: "How do I invite a vendor?", a: "Open the tender and choose facilities." },
            { q: "What is a tender?", a: "A request for quotes sent to vendors." },
        ]);
    });

    it("matches on the answer as well as the question", () => {
        const shaped = shapeFaq(faq, "billing page");

        expect(shaped).toHaveLength(1);
        expect(shaped[0].items).toEqual([{ q: "Can I change plan?", a: "Yes, at any time from the billing page." }]);
    });

    it("drops categories with no match", () => {
        expect(shapeFaq(faq, "nothing matches this")).toEqual([]);
    });
});

const products: Product[] = [
    {
        uuid: "product-uuid",
        name: "Pro",
        tagline: "For busy facilities",
        description: null,
        displaySections: [
            {
                title: "Quoting",
                features: [
                    { symbol: "CHECK", text: "Bid templates" },
                    { symbol: "X", text: "Custom branding" },
                    { symbol: "INFINITY", text: "quote requests" },
                    { symbol: "NUMBER", number: 5, text: "seats" },
                ],
            },
        ],
        isFree: 0,
        billingModel: "FLAT_RATE",
        prices: [
            {
                uuid: "p1",
                price: 99,
                currencyCode: "USD",
                currencySymbol: "$",
                interval: "MONTH",
                intervalCount: 1,
                trialPeriodDays: 14,
            },
            {
                uuid: "p2",
                price: 79,
                currencyCode: "GBP",
                currencySymbol: "£",
                interval: "MONTH",
                intervalCount: 1,
                trialPeriodDays: null,
            },
        ],
    },
];

describe("shapeProducts", () => {
    it("returns every currency when none is asked for", () => {
        expect(shapeProducts(products, undefined)[0].prices).toHaveLength(2);
    });

    it("carries a graduated price's bands, and leaves them off a single rate", () => {
        const [usd, gbp] = products[0].prices ?? [];
        const tiered = [
            {
                ...products[0],
                prices: [
                    {
                        ...usd,
                        tiers: [
                            { upTo: 9, unitAmount: "35.00" },
                            { upTo: null, unitAmount: "25.00" },
                        ],
                    },
                    { ...gbp, tiers: [] },
                ],
            },
        ];

        const [plan] = shapeProducts(tiered, undefined);

        expect(plan.prices?.[0]).toMatchObject({
            tiers: [
                { upTo: 9, unitAmount: "35.00" },
                { upTo: null, unitAmount: "25.00" },
            ],
        });
        expect(plan.prices?.[1]).not.toHaveProperty("tiers");
    });

    it("filters to one currency, case-insensitively", () => {
        expect(shapeProducts(products, "gbp")[0].prices).toEqual([{ price: 79, currency: "GBP", interval: "MONTH" }]);
    });

    it("returns no prices for a currency that is not published", () => {
        expect(shapeProducts(products, "JPY")[0]).not.toHaveProperty("prices");
    });

    // The display symbol carries the meaning; rendering it into the text is what lets a model
    // answer "is X included in this plan".
    it("renders feature symbols into readable text", () => {
        expect(shapeProducts(products, "USD")[0].features).toEqual([
            {
                title: "Quoting",
                features: ["✓ Bid templates", "✗ Custom branding", "Unlimited quote requests", "5 seats"],
            },
        ]);
    });
});

describe("shapeComparison", () => {
    it("keeps two plans that share a name apart", () => {
        const twins = [products[0], { ...products[0], uuid: "twin-uuid" }];
        const shaped = shapeComparison(
            [
                {
                    title: "Quoting",
                    features: [
                        {
                            label: "Quote templates",
                            tooltip: null,
                            values: { "product-uuid": { symbol: "CHECK", number: null } },
                        },
                    ],
                },
            ],
            twins,
        );

        expect(shaped[0].features[0].plans).toEqual({ Pro: "✓ Included", "Pro (2)": "✗ Not included" });
    });

    it("keys each row by plan name and reads an absent plan as not included", () => {
        expect(
            shapeComparison(
                [
                    {
                        title: "Quoting",
                        features: [
                            {
                                label: "Quote templates",
                                tooltip: null,
                                values: { "product-uuid": { symbol: "NUMBER", number: 3 } },
                            },
                            { label: "Invoicing", tooltip: "Raised from tracked work", values: {} },
                        ],
                    },
                ],
                products,
            ),
        ).toEqual([
            {
                title: "Quoting",
                features: [
                    { feature: "Quote templates", plans: { Pro: "3" } },
                    { feature: "Invoicing", note: "Raised from tracked work", plans: { Pro: "✗ Not included" } },
                ],
            },
        ]);
    });
});

const post: BlogPost = {
    slug: "introducing-mediawork",
    title: "Introducing Mediawork",
    excerpt: "Why we built it.",
    authorName: "Graham",
    publishedDate: "2026-01-01T00:00:00.000Z",
    modifiedDate: null,
    bodyHtml: "<p>Hello</p>",
    bodyMarkdown: "Hello",
    seoTitle: null,
    seoDescription: null,
};

describe("shapeBlogPost", () => {
    it("prefers the markdown body", () => {
        expect(shapeBlogPost(post).body).toBe("Hello");
    });

    // bodyMarkdown only exists from the app release that added it; an older deployment should still
    // yield a readable post rather than an empty one.
    it("falls back to the rendered html when markdown is absent", () => {
        expect(shapeBlogPost({ ...post, bodyMarkdown: undefined }).body).toBe("<p>Hello</p>");
    });

    it("carries the canonical post url", () => {
        expect(shapeBlogPost(post).url).toBe("https://www.mediawork.io/blog/introducing-mediawork");
    });
});

describe("the shapes match the advertised output schemas", () => {
    it("for the directory", () => {
        expect(FACILITY_CARD.safeParse(shapeFacilityCard(card)).success).toBe(true);
        expect(FACILITY_PROFILE.safeParse(shapeFacilityProfile(profile)).success).toBe(true);
        expect(FACILITY_PROFILE.safeParse(shapeFacilityProfile({ ...profile, availabilityShared: true })).success).toBe(
            true,
        );
    });

    it("for the FAQ, with and without a query", () => {
        expect(FAQ.safeParse({ faq: shapeFaq(faq, undefined) }).success).toBe(true);
        expect(FAQ.safeParse({ faq: shapeFaq(faq, "quote") }).success).toBe(true);
    });

    it("for plans and the comparison", () => {
        expect(PLAN.array().safeParse(shapeProducts(products, undefined)).success).toBe(true);
        expect(PLAN.array().safeParse(shapeProducts(products, "GBP")).success).toBe(true);

        const comparison = shapeComparison(
            [
                {
                    title: "Quoting",
                    features: [{ label: "Quote templates", tooltip: null, values: {} }],
                },
            ],
            products,
        );

        expect(PLAN_COMPARISON.safeParse(comparison).success).toBe(true);
    });

    it("for a blog post", () => {
        expect(BLOG_POST.safeParse(shapeBlogPost(post)).success).toBe(true);
    });

    it("refuses a shape it does not describe", () => {
        expect(FACILITY_CARD.safeParse({ name: "No url" }).success).toBe(false);
    });
});
