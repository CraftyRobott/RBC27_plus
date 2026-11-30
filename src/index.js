const DEFAULT_UPSTREAM = "https://rbc27.pages.dev";
const DEFAULT_RAW_BASE = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main";
const DEFAULT_CDN_BASE = "https://cdn.jsdelivr.net/gh/CraftyRobott/RBC27_plus@9e3a83d7c953c0bcaf92eb7bcd19a46b6508a3e7";
const UPSTREAM_BASE_TAG = '<base href="https://rbc27.pages.dev/">';

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const upstreamOrigin = env.UPSTREAM_ORIGIN || DEFAULT_UPSTREAM;
    const rawBase = (env.GITHUB_RAW_BASE || DEFAULT_RAW_BASE).replace(/\/$/, "");
    const cdnBase = (env.GITHUB_CDN_BASE || DEFAULT_CDN_BASE).replace(/\/$/, "");

    // Backwards-compatible project asset route. Normal game assets and mods
    // are loaded directly from their respective upstream/CDN hosts.
    if (incomingUrl.pathname.startsWith("/__rbc27/")) {
      const relativePath = incomingUrl.pathname.slice("/__rbc27/".length);
      if (!relativePath || relativePath.split("/").includes("..")) {
        return new Response("Not found", { status: 404 });
      }

      const assetUrl = new URL(relativePath, rawBase + "/");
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

    // Only the HTML entry point is proxied. Relative game assets resolve
    // against the original game host through the injected <base> element.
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
    const loaderUrl = cdnBase + "/public/mod-loader.js";
    const baseTag = UPSTREAM_BASE_TAG;
    const loaderTag = '<script src="' + loaderUrl + '" defer></script>';

    // The base element must appear before relative game resource URLs are parsed.
    if (!/<base\b/i.test(html)) {
      if (/<head\b[^>]*>/i.test(html)) {
        html = html.replace(/(<head\b[^>]*>)/i, "$1" + baseTag);
      } else {
        html = baseTag + html;
      }
    }

    if (!html.includes(loaderUrl)) {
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
    responseHeaders.set("Cache-Control", "no-store");

    return new Response(html, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });
  }
};
