/**
 * oEmbed support for standalone URL lines.
 *
 * Provider metadata comes from https://oembed.com/providers.json and is stored
 * gzip-compressed in the build (see build.ts), so matching works without an
 * extra request. Resolving a match still fetches the provider's oEmbed endpoint;
 * if that fails, the preview keeps the normal link.
 */

import { readInlineBundle } from "./assets";
import { escapeHtml } from "./html";

const PROVIDERS_BUNDLE_ID = "oembed-providers";
const REQUEST_TIMEOUT = 8000;

export interface OEmbedEndpoint {
  schemes?: string[];
  url: string;
  formats?: string[];
}

export interface OEmbedProvider {
  provider_name: string;
  provider_url?: string;
  endpoints: OEmbedEndpoint[];
}

export interface OEmbedMatch {
  provider: string;
  endpoint: string;
}

export interface CompiledProvider extends OEmbedMatch {
  patterns: RegExp[];
}

export interface OEmbedEmbed {
  kind: "iframe" | "photo";
  src: string;
  title: string;
  provider: string;
  width: number;
  height: number;
  sourceUrl: string;
}

interface OEmbedResponse {
  type?: string;
  title?: string;
  provider_name?: string;
  html?: string;
  url?: string;
  width?: number | string;
  height?: number | string;
}

/** Converts an oEmbed scheme pattern (`*` wildcards) into a regular expression. */
function schemePattern(scheme: string): RegExp {
  const escaped = scheme.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}

export function compileProviders(providers: OEmbedProvider[]): CompiledProvider[] {
  const compiled: CompiledProvider[] = [];

  for (const provider of providers) {
    if (!provider || typeof provider.provider_name !== "string") continue;
    const endpoints = Array.isArray(provider.endpoints) ? provider.endpoints : [];

    for (const endpoint of endpoints) {
      if (!endpoint || typeof endpoint.url !== "string" || !endpoint.url) continue;

      const formats = Array.isArray(endpoint.formats)
        ? endpoint.formats.map((format) => String(format).toLowerCase())
        : null;
      if (formats && !formats.includes("json")) continue;

      const schemes = Array.isArray(endpoint.schemes) ? endpoint.schemes : [];
      const patterns = schemes
        .filter((scheme): scheme is string => typeof scheme === "string" && scheme.length > 0)
        .map(schemePattern);
      if (patterns.length === 0) continue;

      compiled.push({ provider: provider.provider_name, endpoint: endpoint.url, patterns });
    }
  }

  return compiled;
}

export function findProvider(url: string, providers: CompiledProvider[]): OEmbedMatch | null {
  for (const provider of providers) {
    if (provider.patterns.some((pattern) => pattern.test(url))) {
      return { provider: provider.provider, endpoint: provider.endpoint };
    }
  }
  return null;
}

export function oembedRequestUrl(endpoint: string, url: string): string {
  const target = new URL(endpoint.replace(/\{format\}/gi, "json"));
  target.searchParams.set("url", url);
  if (!target.searchParams.has("format")) target.searchParams.set("format", "json");
  return target.toString();
}

function positiveNumber(value: unknown): number | null {
  const number =
    typeof value === "number" ? value : typeof value === "string" ? Number.parseFloat(value) : Number.NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}

function safeHttpUrl(value: string, base?: string): string | null {
  if (!value.trim()) return null;

  try {
    const url = new URL(value, base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function extractIframe(
  html: unknown,
  base: string,
): { src: string; width: number | null; height: number | null; title: string } | null {
  if (typeof html !== "string" || !html.trim()) return null;

  const document = new DOMParser().parseFromString(html, "text/html");
  const iframe = document.querySelector("iframe");
  if (!iframe) return null;

  const src = safeHttpUrl(iframe.getAttribute("src") ?? "", base);
  if (!src) return null;

  return {
    src,
    width: positiveNumber(iframe.getAttribute("width")),
    height: positiveNumber(iframe.getAttribute("height")),
    title: iframe.getAttribute("title")?.trim() ?? "",
  };
}

function embedFromResponse(
  data: OEmbedResponse,
  matchedProvider: string,
  sourceUrl: string,
  requestUrl: string,
): OEmbedEmbed | null {
  const provider =
    typeof data.provider_name === "string" && data.provider_name.trim()
      ? data.provider_name.trim()
      : matchedProvider;
  const title =
    typeof data.title === "string" && data.title.trim() ? data.title.trim() : `${provider} embed`;

  const iframe = extractIframe(data.html, requestUrl);
  if (iframe) {
    return {
      kind: "iframe",
      src: iframe.src,
      title: iframe.title || title,
      provider,
      width: iframe.width ?? positiveNumber(data.width) ?? 16,
      height: iframe.height ?? positiveNumber(data.height) ?? 9,
      sourceUrl,
    };
  }

  if (data.type === "photo") {
    const src = typeof data.url === "string" ? safeHttpUrl(data.url, sourceUrl) : null;
    if (src) {
      return {
        kind: "photo",
        src,
        title,
        provider,
        width: positiveNumber(data.width) ?? 0,
        height: positiveNumber(data.height) ?? 0,
        sourceUrl,
      };
    }
  }

  return null;
}

async function fetchOEmbed(url: string): Promise<OEmbedResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(url, {
      mode: "cors",
      credentials: "omit",
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const data = (await response.json()) as unknown;
    return data && typeof data === "object" && !Array.isArray(data) ? (data as OEmbedResponse) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let compiledProviders: Promise<CompiledProvider[] | null> | null = null;
const matches = new Map<string, OEmbedMatch | null>();

function providerMatchers(): Promise<CompiledProvider[] | null> {
  compiledProviders ??= readInlineBundle(PROVIDERS_BUNDLE_ID)
    .then((text) => {
      if (!text) return null;
      const parsed = JSON.parse(text) as unknown;
      return Array.isArray(parsed) ? compileProviders(parsed as OEmbedProvider[]) : null;
    })
    .catch(() => null);
  return compiledProviders;
}

async function matchProvider(url: string): Promise<OEmbedMatch | null> {
  if (matches.has(url)) return matches.get(url)!;

  const providers = await providerMatchers();
  let match = providers ? findProvider(url, providers) : null;

  // Providers often list only one of `example.com` and `www.example.com`.
  if (!match && providers) {
    try {
      const alternate = new URL(url);
      alternate.hostname = alternate.hostname.startsWith("www.")
        ? alternate.hostname.slice(4)
        : `www.${alternate.hostname}`;
      match = findProvider(alternate.toString(), providers);
    } catch {
      // The URL was already validated by the Markdown renderer; ignore here.
    }
  }

  matches.set(url, match);
  return match;
}

export async function resolveOEmbed(sourceUrl: string): Promise<OEmbedEmbed | null> {
  const match = await matchProvider(sourceUrl);
  if (!match) return null;

  const requestUrl = oembedRequestUrl(match.endpoint, sourceUrl);
  const response = await fetchOEmbed(requestUrl);
  return response ? embedFromResponse(response, match.provider, sourceUrl, requestUrl) : null;
}

function clampDimension(value: number): number {
  return Math.min(Math.max(Math.round(value), 1), 10000);
}

function isSameOrigin(src: string): boolean {
  if (typeof location === "undefined") return false;

  try {
    return new URL(src).origin === location.origin;
  } catch {
    return false;
  }
}

export function embedHtml(embed: OEmbedEmbed): string {
  const title = escapeHtml(embed.title);

  if (embed.kind === "photo") {
    return (
      '<figure class="md-embed-photo">' +
      `<img src="${escapeHtml(embed.src)}" alt="${title}" loading="lazy" decoding="async">` +
      "</figure>"
    );
  }

  const width = clampDimension(embed.width);
  const height = clampDimension(embed.height);
  const sandbox = isSameOrigin(embed.src)
    ? "allow-scripts allow-popups allow-presentation"
    : "allow-scripts allow-same-origin allow-popups allow-presentation";

  return (
    `<figure class="md-embed-frame" style="--embed-aspect: ${width} / ${height}">` +
    `<iframe src="${escapeHtml(embed.src)}" title="${title}" loading="lazy" ` +
    `allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen ` +
    'referrerpolicy="strict-origin-when-cross-origin" ' +
    `sandbox="${sandbox}"></iframe>` +
    "</figure>"
  );
}
