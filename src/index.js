const DEFAULT_UPSTREAM = "https://rbc27.pages.dev";
const DEFAULT_RAW_BASE = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main";
const DEFAULT_RENDERER_URL = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main/public/scorebug/scorebug.js";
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
    // Keep RBC27+ Worker endpoints on this origin. In particular, the live
    // mod loader fetches /__rbc27-live/mods.json from this Worker.
    if (/^\\/(?:__rbc27-live|__rbc27-scorebug|__rbc27)(?:\\/|$)/i.test(value)) return location.origin + value;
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

  // GameMaker loads scorebug.js by assigning script.src directly. The
  // setAttribute hook below does not see that property setter, so intercept it
  // explicitly to ensure the renderer is served through the Worker proxy.
  // The encrypted game pack creates the live scorebug renderer as a Blob.
  // Retain Blob objects by URL so its source can be patched before execution.
  const nativeCreateObjectURL = URL.createObjectURL.bind(URL);
  const nativeRevokeObjectURL = URL.revokeObjectURL.bind(URL);
  const blobSources = new Map();
  URL.createObjectURL = function(object) {
    const url = nativeCreateObjectURL(object);
    if (object instanceof Blob) blobSources.set(url, object);
    return url;
  };
  URL.revokeObjectURL = function(url) {
    blobSources.delete(String(url));
    return nativeRevokeObjectURL(url);
  };

  const scriptSrc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
  if (scriptSrc && scriptSrc.configurable && scriptSrc.set) {
    Object.defineProperty(HTMLScriptElement.prototype, "src", {
      configurable: scriptSrc.configurable,
      enumerable: scriptSrc.enumerable,
      get: scriptSrc.get,
      set(value) {
        const originalValue = String(value);
        const blob = blobSources.get(originalValue);
        blobSources.delete(originalValue);

        // The live renderer is ~126 KB. Avoid reading the much larger game
        // bundle or unrelated small image/font Blobs.
        if (blob && blob.size >= 100000 && blob.size <= 200000) {
          blob.text().then(source => {
            const hasD2Rule = source.includes("if (isD2Game(controller)) return 'espn';");
            const hasForcedRule = source.includes("if (forced && window.RBC27H2HGameplay?.active) return forced;");
            if (!source.includes("function selectedScorebug(controller)") || !hasD2Rule || !hasForcedRule) {
              scriptSrc.set.call(this, toUpstream(originalValue));
              return;
            }

            // A manual network choice must beat the automatic D2-to-ESPN rule.
            const patched = source
              .replace(
                "if (forced && window.RBC27H2HGameplay?.active) return forced;",
                "if (forced) return forced;"
              )
              .replace(
                "if (isD2Game(controller)) return 'espn';",
                "if (!forced && isD2Game(controller)) return 'espn';"
              );

            if (patched === source) {
              scriptSrc.set.call(this, toUpstream(originalValue));
              return;
            }

            const patchedUrl = nativeCreateObjectURL(
              new Blob([patched], { type: blob.type || "text/javascript" })
            );
            this.addEventListener("load", () => nativeRevokeObjectURL(patchedUrl), { once: true });
            this.addEventListener("error", () => nativeRevokeObjectURL(patchedUrl), { once: true });
            scriptSrc.set.call(this, patchedUrl);
            console.info("[RBC27+] Applied manual scorebug override precedence patch.");
          }).catch(error => {
            console.warn("[RBC27+] Could not inspect live scorebug Blob; loading original.", error);
            scriptSrc.set.call(this, toUpstream(originalValue));
          });
          return;
        }

        scriptSrc.set.call(this, toUpstream(originalValue));
      }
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

function noStoreHeaders(source) {
  const headers = new Headers(source || undefined);
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  headers.set("Pragma", "no-cache");
  headers.set("Expires", "0");
  headers.delete("ETag");
  headers.delete("Last-Modified");
  return headers;
}

async function fetchFresh(url, init = {}) {
  const headers = new Headers(init.headers || undefined);
  headers.set("Cache-Control", "no-cache");
  headers.set("Pragma", "no-cache");
  return fetch(url, {
    ...init,
    headers,
    cache: "no-store"
  });
}

export default {
  async fetch(request, env) {
    try {
    const incomingUrl = new URL(request.url);
    const upstreamOrigin = env.UPSTREAM_ORIGIN || DEFAULT_UPSTREAM;
    const rawBase = (env.GITHUB_RAW_BASE || DEFAULT_RAW_BASE).replace(/\/+$/, "");
    // Always use the public, Worker-accessible renderer copy. The original source repository is private.
    const rendererUrl = DEFAULT_RENDERER_URL;

    // Live project-code route. Loader, config, and mods are always fetched from
    // the current GitHub main branch and are never cached by the browser/Worker.
    if (incomingUrl.pathname.startsWith("/__rbc27-live/")) {
      const relativePath = incomingUrl.pathname.slice("/__rbc27-live/".length);
      const isFightSongAsset =
        relativePath.startsWith("assets/fight-songs/") &&
        /^assets\/fight-songs\/[0-9]+\.(?:mp3|ogg|wav)$/i.test(relativePath);
      const allowed =
        relativePath === "mods.json" ||
        relativePath === "public/mod-loader.js" ||
        (relativePath.startsWith("mods/") && /^[A-Za-z0-9._/-]+$/.test(relativePath)) ||
        isFightSongAsset;
      if (!allowed || relativePath.split("/").includes("..") ||
          (request.method !== "GET" && request.method !== "HEAD")) {
        return new Response("Not found", { status: 404, headers: noStoreHeaders() });
      }

      const assetUrl = new URL(relativePath, rawBase + "/").toString();
      const upstreamResponse = await fetchFresh(assetUrl, { method: request.method });
      const headers = noStoreHeaders(upstreamResponse.headers);
      if (relativePath.endsWith(".js")) headers.set("Content-Type", "application/javascript; charset=utf-8");
      if (relativePath.endsWith(".json")) headers.set("Content-Type", "application/json; charset=utf-8");
      if (/\.mp3$/i.test(relativePath)) headers.set("Content-Type", "audio/mpeg");
      else if (/\.ogg$/i.test(relativePath)) headers.set("Content-Type", "audio/ogg");
      else if (/\.wav$/i.test(relativePath)) headers.set("Content-Type", "audio/wav");
      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers
      });
    }

    // Same-origin proxy for scorebug artwork and lookup data. Renderer source
    // is read from the current game-repository main branch, not a stale SHA.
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
        return new Response("Not found", { status: 404, headers: noStoreHeaders() });
      }

      const assetUrl = relativePath === "html5game/scorebug.js"
        ? rendererUrl
        : new URL(relativePath + incomingUrl.search, upstreamOrigin + "/").toString();
      // Use the same Worker-safe fetch path for artwork and renderer files.
      // Passing Cloudflare's `cf` options through the Request constructor can
      // throw before the upstream request is made, returning 500 for every image.
      const assetResponse = await fetchFresh(assetUrl, {
        method: request.method,
        headers: request.headers
      });
      const headers = noStoreHeaders(assetResponse.headers);
      if (relativePath === "html5game/scorebug.js") {
        headers.set("Content-Type", "application/javascript; charset=utf-8");
      }
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      });
    }

    // Backwards-compatible project asset route for older integrations.
    if (incomingUrl.pathname.startsWith("/__rbc27/")) {
      const relativePath = incomingUrl.pathname.slice("/__rbc27/".length);
      if (!relativePath || relativePath.split("/").includes("..")) {
        return new Response("Not found", { status: 404 });
      }
      const assetUrl = new URL(relativePath, rawBase + "/");
      const assetResponse = await fetchFresh(assetUrl.toString());
      if (!assetResponse.ok) {
        return new Response("RBC27+ project asset not found", {
          status: assetResponse.status,
          headers: noStoreHeaders()
        });
      }
      const headers = noStoreHeaders(assetResponse.headers);
      if (relativePath.endsWith(".js")) headers.set("Content-Type", "application/javascript; charset=utf-8");
      else if (relativePath.endsWith(".json")) headers.set("Content-Type", "application/json; charset=utf-8");
      return new Response(assetResponse.body, { status: assetResponse.status, headers });
    }

    // Only the HTML entry point is proxied. Relative game assets are rewritten
    // client-side to the original game host, not fetched through this Worker.
    const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, upstreamOrigin);
    const upstreamHeaders = new Headers(request.headers);
    upstreamHeaders.delete("host");
    const upstreamResponse = await fetchFresh(upstreamUrl.toString(), {
      method: request.method,
      headers: upstreamHeaders,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "follow"
    });
    const contentType = upstreamResponse.headers.get("content-type") || "";
    if (!contentType.includes("text/html") || request.method === "HEAD") {
      const headers = noStoreHeaders(upstreamResponse.headers);
      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers
      });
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

    // The upstream <base> tag would otherwise resolve this script against
    // rbc27.pages.dev. Use an absolute URL to the Worker host.
    const loaderUrl = "https://rbc27-plus.cr4ften.workers.dev/__rbc27-live/public/mod-loader.js";
    const baseTag = UPSTREAM_BASE_TAG;
    const assetPatchTag = '<script id="rbc27-asset-origin-patch">' + ASSET_ORIGIN_PATCH + '</script>';
    const loaderTag = '<script src="' + loaderUrl + '" defer></script>';

    const headEnd = html.toLowerCase().lastIndexOf("</head>");
    if (headEnd >= 0) html = html.slice(0, headEnd) + brandHeadTags + html.slice(headEnd);
    else {
      const headOpen = html.match(/<head[^>]*>/i);
      if (headOpen) html = html.replace(headOpen[0], headOpen[0] + brandHeadTags);
      else html = brandHeadTags + html;
    }

    if (!/<base\b/i.test(html)) {
      if (/<head\b[^>]*>/i.test(html)) html = html.replace(/(<head\b[^>]*>)/i, "$1" + baseTag);
      else html = baseTag + html;
    }
    if (!html.includes('id="rbc27-asset-origin-patch"')) {
      if (/<head\b[^>]*>/i.test(html)) html = html.replace(/(<head\b[^>]*>)/i, "$1" + assetPatchTag);
      else html = assetPatchTag + html;
    }
    if (!html.includes(loaderUrl)) {
      if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, loaderTag + "</head>");
      else if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, loaderTag + "</body>");
      else html += loaderTag;
    }

    const responseHeaders = noStoreHeaders(upstreamResponse.headers);
    responseHeaders.delete("content-length");
    responseHeaders.delete("content-encoding");
    return new Response(html, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });
    } catch (error) {
      console.error("[RBC27+] Worker request failed:", error && error.stack ? error.stack : error);
      return new Response(
        "RBC27+ Worker error: " + (error && error.message ? error.message : String(error)),
        { status: 500, headers: noStoreHeaders({ "Content-Type": "text/plain; charset=utf-8" }) }
      );
    }
  }
};
