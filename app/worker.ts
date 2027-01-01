import { onRequestGet as handleQuotesGet } from "../functions/api/quotes";

const worker = {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/quotes") {
      if (request.method !== "GET") {
        return Response.json(
          { error: "Method not allowed" },
          {
            status: 405,
            headers: { Allow: "GET", "Cache-Control": "no-store" },
          }
        );
      }
      return handleQuotesGet({ request });
    }

    return Response.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  },
};

export default worker;
