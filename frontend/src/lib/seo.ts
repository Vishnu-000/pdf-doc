import { ToolMetadata } from '../registry/types';

export const SITE_BASE_URL = 'https://pdf-doc-app.web.app';
export const OG_IMAGE_URL = `${SITE_BASE_URL}/og-image.png`;

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(data: Record<string, any>) {
  let script = document.head.querySelector('script#pdfdoc-jsonld') as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'pdfdoc-jsonld';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

/**
 * Updates document title, meta tags, Open Graph, Twitter cards, canonical link,
 * and Schema.org JSON-LD dynamically for Home or any specific tool route.
 */
export function updateSeoMetadata(tool?: ToolMetadata | null) {
  if (typeof document === 'undefined') return;

  if (!tool) {
    const title = 'PDF-Doc — Free Online PDF & Word Editor, Converter, Merger & AI Tools';
    const description =
      'Free privacy-first online PDF toolkit with 24 in-browser tools: merge, split, compress, edit PDF & Word, convert PDF to Word/Excel/PPT/JPG, protect, unlock, OCR, compare, and AI document chat. Zero server uploads.';
    const url = `${SITE_BASE_URL}/`;

    document.title = title;
    upsertMetaTag('name', 'description', description);
    upsertMetaTag(
      'name',
      'keywords',
      'PDF-Doc, pdf editor online, merge pdf, split pdf, compress pdf, pdf to word, word to pdf, excel to pdf, protect pdf, unlock pdf, ocr pdf, compare pdf, ai pdf summary, free online pdf tools'
    );
    upsertCanonical(url);

    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:url', url);
    upsertMetaTag('property', 'og:image', OG_IMAGE_URL);
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);
    upsertMetaTag('name', 'twitter:image', OG_IMAGE_URL);

    upsertJsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: 'PDF-Doc',
          url,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${SITE_BASE_URL}/?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'SoftwareApplication',
          name: 'PDF-Doc',
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web Browser',
          url,
          description,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          publisher: { '@type': 'Organization', name: 'HiddenWave' },
        },
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'Are my PDF and Word files uploaded to a server?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'No. All 24 tools in PDF-Doc run 100% locally in your web browser memory with zero file uploads.',
              },
            },
            {
              '@type': 'Question',
              name: 'Is PDF-Doc free to use without limits?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. You can merge, split, compress, edit PDF & Word, protect, unlock, OCR, compare, and summarize documents for free with no account required.',
              },
            },
            {
              '@type': 'Question',
              name: 'Can I edit both PDF and Word (.docx) files?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. The Edit PDF & Word tool lets you edit PDF text, highlights, redactions, drawings, and images, as well as edit Word (.docx) headings, paragraphs, and tables and export to DOCX or PDF.',
              },
            },
          ],
        },
      ],
    });
    return;
  }

  const title = `${tool.name} Online Free — 100% In-Browser | PDF-Doc`;
  const description = `${tool.description} Runs 100% privately in your browser with no file uploads, no watermarks, and no signup.`;
  const url = `${SITE_BASE_URL}/${tool.id}`;

  document.title = title;
  upsertMetaTag('name', 'description', description);
  upsertMetaTag(
    'name',
    'keywords',
    `${tool.name.toLowerCase()}, ${tool.id}, ${tool.category.toLowerCase()}, free online pdf tool, in-browser pdf, PDF-Doc`
  );
  upsertCanonical(url);

  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  upsertMetaTag('property', 'og:url', url);
  upsertMetaTag('property', 'og:image', OG_IMAGE_URL);
  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
  upsertMetaTag('name', 'twitter:image', OG_IMAGE_URL);

  upsertJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: `${tool.name} — PDF-Doc`,
        applicationCategory: 'UtilityApplication',
        operatingSystem: 'Web Browser',
        url,
        description,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_BASE_URL}/` },
          { '@type': 'ListItem', position: 2, name: tool.name, item: url },
        ],
      },
    ],
  });
}
