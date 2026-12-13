import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compileProviders, embedHtml, findProvider, oembedRequestUrl, type OEmbedProvider } from "../src/oembed";

const providers = JSON.parse(readFileSync("src/oembed-providers.json", "utf8")) as OEmbedProvider[];
const compiled = compileProviders(providers);

describe("oEmbed provider matching", () => {
  test("matches YouTube watch and short URLs", () => {
    expect(findProvider("https://www.youtube.com/watch?v=aircAruvnKk", compiled)).toEqual({
      provider: "YouTube",
      endpoint: "https://www.youtube.com/oembed",
    });
    expect(findProvider("https://youtu.be/aircAruvnKk", compiled)).toEqual({
      provider: "YouTube",
      endpoint: "https://www.youtube.com/oembed",
    });
  });

  test("matches Vimeo URLs", () => {
    expect(findProvider("https://vimeo.com/76979871", compiled)).toEqual({
      provider: "Vimeo",
      endpoint: "https://vimeo.com/api/oembed.{format}",
    });
  });

  test("does not match unsupported hosts", () => {
    expect(findProvider("https://not-a-real-oembed-provider.invalid/video", compiled)).toBeNull();
  });

  test("ignores endpoints that cannot return JSON", () => {
    const onlyXml = compileProviders([
      {
        provider_name: "XML only",
        endpoints: [
          {
            schemes: ["https://example.invalid/*"],
            url: "https://example.invalid/oembed",
            formats: ["xml"],
          },
        ],
      },
    ]);

    expect(findProvider("https://example.invalid/watch", onlyXml)).toBeNull();
  });
});

describe("oEmbed request URLs", () => {
  test("adds the source URL and requests JSON", () => {
    expect(
      oembedRequestUrl(
        "https://www.youtube.com/oembed",
        "https://www.youtube.com/watch?v=aircAruvnKk",
      ),
    ).toBe(
      "https://www.youtube.com/oembed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DaircAruvnKk&format=json",
    );
  });

  test("expands a {format} placeholder", () => {
    const url = oembedRequestUrl("https://vimeo.com/api/oembed.{format}", "https://vimeo.com/76979871");
    expect(url).toContain("format=json");
    expect(url).not.toContain("{format}");
  });
});

describe("oEmbed markup", () => {
  test("renders a sandboxed iframe with escaped attributes", () => {
    const html = embedHtml({
      kind: "iframe",
      src: "https://www.youtube.com/embed/aircAruvnKk",
      title: 'A "video"',
      provider: "YouTube",
      width: 200,
      height: 113,
      sourceUrl: "https://www.youtube.com/watch?v=aircAruvnKk",
    });

    expect(html).toContain('class="md-embed-frame"');
    expect(html).toContain("--embed-aspect: 200 / 113");
    expect(html).toContain('title="A &quot;video&quot;"');
    expect(html).toContain("sandbox=\"allow-scripts allow-same-origin");
  });

  test("renders a responsive photo", () => {
    const html = embedHtml({
      kind: "photo",
      src: "https://example.invalid/photo.jpg",
      title: "A photo",
      provider: "Example",
      width: 1200,
      height: 800,
      sourceUrl: "https://example.invalid/post/1",
    });

    expect(html).toContain('class="md-embed-photo"');
    expect(html).toContain('src="https://example.invalid/photo.jpg"');
    expect(html).toContain('alt="A photo"');
  });
});
