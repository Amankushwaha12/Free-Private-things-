import type {CategoryMeta, ToolDefinition} from '../types/tool';
import {getToolFaqs} from './toolFaqs';

const SITE_NAME = 'QuickPDFTools by Lobaverse';
const DEFAULT_TITLE = 'QuickPDFTools by Lobaverse – Free Offline PDF Toolkit';
const DEFAULT_DESCRIPTION =
  'Merge, split, compress, sign, edit, flatten, redact, and convert PDFs 100% offline in your browser with QuickPDFTools by Lobaverse. Zero uploads, zero tracking.';

function setMetaTag(
  selector: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string,
): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonicalLink(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function setRouteJsonLd(
  tool: ToolDefinition | null,
  categoryMeta: CategoryMeta | null,
  canonicalUrl: string,
): void {
  const id = 'quickpdftools-route-jsonld';
  let script = document.head.querySelector<HTMLScriptElement>(`#${id}`);
  if (!tool && !categoryMeta) {
    script?.remove();
    return;
  }

  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }

  const origin =
    window.location.protocol === 'http:' ||
    window.location.protocol === 'https:'
      ? window.location.origin
      : 'https://quickpdftools.lobaverse.com';

  if (categoryMeta && !tool) {
    const data = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: `${categoryMeta.label} PDF Tools – ${SITE_NAME}`,
          url: canonicalUrl,
          description: `${categoryMeta.description} 100% offline in your browser with zero uploads.`,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'QuickPDFTools',
              item: `${origin}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: categoryMeta.label,
              item: canonicalUrl,
            },
          ],
        },
      ],
    };
    script.textContent = JSON.stringify(data);
    return;
  }

  if (!tool) return;

  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `${tool.name} – ${SITE_NAME}`,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'All',
        url: canonicalUrl,
        description: `${tool.shortDescription} Runs 100% offline in your browser with zero uploads.`,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        creator: {
          '@type': 'Organization',
          name: 'Lobaverse',
          url: 'https://lobaverse.com',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'QuickPDFTools',
            item: `${origin}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: tool.name,
            item: canonicalUrl,
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: getToolFaqs(tool).map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  };

  script.textContent = JSON.stringify(data);
}

/**
 * Updates document title, meta description, OpenGraph, Twitter Card,
 * canonical URL, and route-level Schema.org JSON-LD on every route change.
 */
export function syncRouteSeo(
  tool: ToolDefinition | null,
  categoryMeta: CategoryMeta | null = null,
): void {
  if (typeof document === 'undefined') return;

  const title = tool
    ? `${tool.name} Offline Free – ${SITE_NAME}`
    : categoryMeta
      ? `${categoryMeta.label} PDF Tools Offline – ${SITE_NAME}`
      : DEFAULT_TITLE;
  const description = tool
    ? `${tool.shortDescription} Use ${tool.name} 100% locally in your browser with QuickPDFTools by Lobaverse — zero uploads and complete privacy.`
    : categoryMeta
      ? `${categoryMeta.description} Use all ${categoryMeta.label} PDF tools 100% offline in your browser with QuickPDFTools by Lobaverse.`
      : DEFAULT_DESCRIPTION;

  const isHttp =
    window.location.protocol === 'http:' ||
    window.location.protocol === 'https:';
  const canonicalUrl = isHttp
    ? `${window.location.origin}${window.location.pathname}`
    : tool
      ? `https://quickpdftools.lobaverse.com/${tool.id}`
      : categoryMeta
        ? `https://quickpdftools.lobaverse.com/category/${categoryMeta.id}`
        : 'https://quickpdftools.lobaverse.com/';

  document.title = title;

  setMetaTag('meta[name="description"]', 'name', 'description', description);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag(
    'meta[property="og:description"]',
    'property',
    'og:description',
    description,
  );
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaTag(
    'meta[name="twitter:description"]',
    'name',
    'twitter:description',
    description,
  );

  if (isHttp) {
    setCanonicalLink(canonicalUrl);
  }
  setRouteJsonLd(tool, categoryMeta, canonicalUrl);
}
