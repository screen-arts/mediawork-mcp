import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getBlogPost, getBlogPosts, getFaq, getPlans } from "@/lib/content-api";
import { BLOG_CARD, BLOG_POST, FAQ, PLAN, PLAN_COMPARISON } from "@/mcp/output";
import { shapeBlogCard, shapeBlogPost, shapeComparison, shapeFaq, shapeProducts } from "@/mcp/shape";
import { json, LOCALE_ARG, notFound } from "@/mcp/tools/common";

export function registerContentTools(server: McpServer) {
    server.registerTool(
        "search_faq",
        {
            title: "Search the Mediawork FAQ",
            description:
                "Mediawork's published FAQ, grouped by category. With a query, returns matching questions and " +
                "their answers; without one, returns every question so you can pick which to search for.",
            inputSchema: z.object({
                query: z.string().optional().describe("Matched against both questions and answers"),
                locale: LOCALE_ARG,
            }),
            outputSchema: FAQ,
        },
        async ({ query, locale }) => json({ faq: shapeFaq(await getFaq(locale), query, locale) }),
    );

    server.registerTool(
        "list_blog_posts",
        {
            title: "List blog posts",
            description:
                "Published posts from the Mediawork blog, newest first. Use get_blog_post with a returned `slug` " +
                "to read one in full.",
            inputSchema: z.object({ locale: LOCALE_ARG }),
            outputSchema: z.object({ posts: z.array(BLOG_CARD) }),
        },
        async ({ locale }) => json({ posts: (await getBlogPosts()).map((post) => shapeBlogCard(post, locale)) }),
    );

    server.registerTool(
        "get_blog_post",
        {
            title: "Read a blog post",
            description: "The full body of one published blog post, as markdown.",
            inputSchema: z.object({
                slug: z.string().describe("From a list_blog_posts result"),
                locale: LOCALE_ARG,
            }),
            outputSchema: BLOG_POST,
        },
        async ({ slug, locale }) => {
            const post = await getBlogPost(slug);

            if (!post) {
                return notFound(`No published blog post with the slug "${slug}"`);
            }

            return json(shapeBlogPost(post, locale));
        },
    );

    server.registerTool(
        "get_plans",
        {
            title: "Get subscription plans and pricing",
            description:
                "Mediawork's subscription plans: what each includes, and its prices, plus `comparison`, a feature-by-feature " +
                "table of every plan. Prices are published in several currencies — pass `currency` to return just one. " +
                "A per-user price may carry `tiers`, graduated bands: each user is charged at the rate of the band they " +
                "fall in, `upTo` is the band's last user (null on the open last band), and `price` is the first band's rate.",
            inputSchema: z.object({
                currency: z.string().optional().describe("ISO currency code, e.g. USD, GBP, EUR"),
                locale: LOCALE_ARG,
            }),
            outputSchema: z.object({ plans: z.array(PLAN), comparison: PLAN_COMPARISON }),
        },
        async ({ currency, locale }) => {
            const { products, comparison } = await getPlans(locale);

            return json({
                plans: shapeProducts(products, currency, locale),
                comparison: shapeComparison(comparison, products),
            });
        },
    );
}
