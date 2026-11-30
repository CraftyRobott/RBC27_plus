const DEFAULT_UPSTREAM = "https://rbc27.pages.dev";
const DEFAULT_RAW_BASE = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main";
const INJECTED_LOADER = "/__rbc27/public/mod-loader.js";

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const upstreamOrigin = env.UPSTREAM_ORIGIN || DEFAULT_UPSTREAM;
    const rawBase = env.GITHUB_RAW_BASE || DEFAULT_RAW_BASE;

    // Serve project-owned loader, configuration, and mod files from this GitHub repo.
    if (incomingUrl.pathname.startsWith("/__rbc27/")) {
      const relativePath = incomingUrl.pathname.slice("/__rbc27/".length);
      if (!relativePath || relativePath.includes("..")) {
        return new Response("Not found", { status: 404 });
      }

      const assetUrl = new URL(relativePath, rawBase.endsWith("/") ? rawBase : rawBase + "/");
      const assetResponse = await fetch(assetUrl.toString(), {
        headers: { "User-Agent": "RBC27-Plus-Worker" }
      });

      if (!assetResponse.ok) {
        return new Response("RBC27+ project asset not found", { status: assetResponse.status });
      }

      const headers = new Headers(assetResponse.headers);
      headers.set("Cache-Control", "public, max-age=60");
      if (relativePath.endsWith(".js")) {
        headers.set("Content-Type", "application/javascript; charset=utf-8");
      } else if (relativePath.endsWith(".json")) {
        headers.set("Content-Type", "application/json; charset=utf-8");
      }
      return new Response(assetResponse.body, { status: assetResponse.status, headers });
    }

    // Proxy the live game. The game itself is never copied into this repository.
    const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, upstreamOrigin);
    const upstreamHeaders = new Headers(request.headers);
    upstreamHeaders.delete("host");

    const upstreamRequest = new Request(upstreamUrl.toString(), {
      method: request.method,
      headers: upstreamHeaders,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "follow"
    });

    const upstreamResponse = await fetch(upstreamRequest);

    const contentType = upstreamResponse.headers.get("content-type") || "";
    if (!contentType.includes("text/html") || request.method === "HEAD") {
      return upstreamResponse;
    }

    let html = await upstreamResponse.text();
    const loaderTag = `<script src="${INJECTED_LOADER}" defer></script>`;

    if (!html.includes(INJECTED_LOADER)) {
      if (/<\/head>/i.test(html)) {
        html = html.replace(/<\/head>/i, loaderTag + "</head>");
      } else if (/<\/body>/i.test(html)) {
        html = html.replace(/<\/body>/i, loaderTag + "</body>");
      } else {
        html += loaderTag;
      }
    }

    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.delete("content-length");
    responseHeaders.delete("content-encoding");
    responseHeaders.delete("etag");

    return new Response(html, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });
  }
};
