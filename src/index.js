const DEFAULT_UPSTREAM = "https://rbc27.pages.dev";
const DEFAULT_RAW_BASE = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main";
const DEFAULT_CDN_BASE = "https://cdn.jsdelivr.net/gh/CraftyRobott/RBC27_plus@69e7197776cf9522754a4c9e12ea97b4f1973d8a";
const UPSTREAM_BASE_TAG = '<base href="https://rbc27.pages.dev/">';

// Runs before the game scripts. The game removes its injected <base> element
// during startup, so route dynamically-created relative asset URLs explicitly.
const ASSET_ORIGIN_PATCH = `(() => {
  const upstream = "https://rbc27.pages.dev/";
  const upstreamOrigin = new URL(upstream).origin;
  const scorebugProxyPrefix = "/__rbc27-scorebug";
  const isScorebugAsset = (pathname) =>
    /^\\/html5game\\/(?:cw|abc|espn|fox|cbs|nbc)\\//i.test(pathname) ||
    pathname === "/html5game/v2/lookup.csv" || pathname === "/html5game/scorebug.js";
  const toUpstream = (value) => {
    if (typeof value !== "string" || value === "") return value;
    if (/^(?:data:|blob:|javascript:|#|\\/\\/)/i.test(value)) return value;
    try {
      const url = new URL(value, upstream);
      if (url.origin === upstreamOrigin && isScorebugAsset(url.pathname)) {
        return location.origin + scorebugProxyPrefix + url.pathname + url.search + url.hash;
      }
      return url.href;
    } catch { return value; }
  };

  const imageSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  if (imageSrc && imageSrc.configurable && imageSrc.set) {
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      configurable: imageSrc.configurable,
      enumerable: imageSrc.enumerable,
      get: imageSrc.get,
      set(value) { imageSrc.set.call(this, toUpstream(String(value))); }
    });
  }

  const imageSrcset = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "srcset");
  if (imageSrcset && imageSrcset.configurable && imageSrcset.set) {
    Object.defineProperty(HTMLImageElement.prototype, "srcset", {
      configurable: imageSrcset.configurable,
      enumerable: imageSrcset.enumerable,
      get: imageSrcset.get,
      set(value) {
        const rewritten = String(value).split(",").map(candidate => {
          const parts = candidate.trim().split(/\\s+/);
          if (parts[0]) parts[0] = toUpstream(parts[0]);
          return parts.join(" ");
        }).join(", ");
        imageSrcset.set.call(this, rewritten);
      }
    });
  }

  const nativeSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    const attr = String(name).toLowerCase();
    if (attr === "src" || attr === "href") {
      const tag = this.tagName;
      if (["IMG", "SCRIPT", "LINK", "SOURCE", "AUDIO", "VIDEO"].includes(tag)) {
        value = toUpstream(String(value));
      }
    } else if (attr === "srcset" && this.tagName === "IMG") {
      value = String(value).split(",").map(candidate => {
        const parts = candidate.trim().split(/\\s+/);
        if (parts[0]) parts[0] = toUpstream(parts[0]);
        return parts.join(" ");
      }).join(", ");
    }
    return nativeSetAttribute.call(this, name, value);
  };

  const nativeFetch = window.fetch;
  window.fetch = function(input, init) {
    if (typeof input === "string" || input instanceof URL) {
      input = toUpstream(String(input));
    }
    return nativeFetch.call(this, input, init);
  };

  const nativeXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    return nativeXhrOpen.call(this, method, toUpstream(String(url)), ...rest);
  };

  console.info("[RBC27+] Relative game asset routing enabled.");
})();`;

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const upstreamOrigin = env.UPSTREAM_ORIGIN || DEFAULT_UPSTREAM;
    const rawBase = (env.GITHUB_RAW_BASE || DEFAULT_RAW_BASE).replace(/\/$/, "");
    const cdnBase = (env.GITHUB_CDN_BASE || DEFAULT_CDN_BASE).replace(/\/$/, "");

    // Same-origin proxy for scorebug artwork and lookup data only.
    // Normal game assets (including team logos) continue loading directly from
    // rbc27.pages.dev; only these small scorebug-specific paths use the Worker.
    if (incomingUrl.pathname.startsWith("/__rbc27-scorebug/")) {
      const relativePath = incomingUrl.pathname.slice("/__rbc27-scorebug/".length);
      const allowedFolder = ["cw", "abc", "espn", "fox", "cbs", "nbc"]
        .some(folder => relativePath.startsWith("html5game/" + folder + "/"));
      const allowed =
        (allowedFolder && /^[A-Za-z0-9._/-]+$/.test(relativePath)) ||
        relativePath === "html5game/v2/lookup.csv" ||
        relativePath === "html5game/scorebug.js";
      if (!allowed || relativePath.split("/").includes("..") ||
          (request.method !== "GET" && request.method !== "HEAD")) {
        return new Response("Not found", { status: 404 });
      }

      const assetUrl = relativePath === "html5game/scorebug.js"
        ? "https://raw.githubusercontent.com/CraftyRobott/TFM-s-RBC27/c06438eaf8128f5ce9354cce1cb057aabdd9e206/retro-bowl-college-27-archive/original/html5game/scorebug.js"
        : new URL(relativePath + incomingUrl.search, upstreamOrigin + "/").toString();
      const assetHeaders = new Headers(request.headers);
      assetHeaders.delete("host");
      const assetResponse = await fetch(new Request(assetUrl, {
        method: request.method,
        headers: assetHeaders,
        redirect: "follow"
      }));
      const headers = new Headers(assetResponse.headers);
      headers.set("Cache-Control", relativePath === "html5game/scorebug.js" ? "no-store" : "public, max-age=3600");
      if (relativePath === "html5game/scorebug.js") headers.set("Content-Type", "application/javascript; charset=utf-8");
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      });
    }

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

    // Only the HTML entry point is proxied. Relative game assets are rewritten
    // client-side to the original game host, not fetched through this Worker.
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
    const iconUrl = rawBase + "/public/rbc27-icon.svg";
    const appleIconUrl = rawBase + "/public/apple-touch-icon.png";
    const manifestUrl = rawBase + "/public/manifest.webmanifest";
    const brandHeadTags =
      '<link rel="icon" type="image/svg+xml" href="' + iconUrl + '">' +
      '<link rel="apple-touch-icon" sizes="180x180" href="' + appleIconUrl + '">' +
      '<link rel="manifest" href="' + manifestUrl + '">' +
      '<meta name="theme-color" content="#170044">' +
      '<meta name="apple-mobile-web-app-title" content="RBC27+">';

    const loaderUrl = cdnBase + "/public/mod-loader.js";
    const baseTag = UPSTREAM_BASE_TAG;
    const assetPatchTag = '<script id="rbc27-asset-origin-patch">' + ASSET_ORIGIN_PATCH + '</script>';
    const loaderTag = '<script src="' + loaderUrl + '" defer></script>';
    // Apply RBC27+ branding after any original game icon declarations.
    const headEnd = html.toLowerCase().lastIndexOf("</head>");
    if (headEnd >= 0) {
      html = html.slice(0, headEnd) + brandHeadTags + html.slice(headEnd);
    } else {
      const headOpen = html.match(/<head[^>]*>/i);
      if (headOpen) html = html.replace(headOpen[0], headOpen[0] + brandHeadTags);
      else html = brandHeadTags + html;
    }


    // Insert the base and routing patch before the game's own scripts execute.
    if (!/<base\b/i.test(html)) {
      if (/<head\b[^>]*>/i.test(html)) {
        html = html.replace(/(<head\b[^>]*>)/i, "$1" + baseTag);
      } else {
        html = baseTag + html;
      }
    }

    if (!html.includes('id="rbc27-asset-origin-patch"')) {
      if (/<head\b[^>]*>/i.test(html)) {
        html = html.replace(/(<head\b[^>]*>)/i, "$1" + assetPatchTag);
      } else {
        html = assetPatchTag + html;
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
