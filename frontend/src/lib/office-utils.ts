import { PDFFont } from 'pdf-lib';

export interface XmlNode {
  name: string;
  localName: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeXmlEntities(str: string): string {
  return str.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, code) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const cp = parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    if (code.startsWith('#')) {
      const cp = parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    return ENTITY_MAP[code] ?? match;
  });
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(attrStr)) !== null) {
    const key = m[1];
    const localKey = key.includes(':') ? key.split(':').pop() || key : key;
    const val = decodeXmlEntities(m[2] ?? m[3] ?? '');
    attrs[key] = val;
    if (localKey !== key) attrs[localKey] = val;
  }
  return attrs;
}

/**
 * Lightweight, zero-dependency XML tree parser safe in both Browser and Node/Vitest.
 */
export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { name: 'root', localName: 'root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];

  // Strip XML declaration and comments
  const cleaned = xml
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const tokenRegex = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    const current = stack[stack.length - 1];

    if (match[1] !== undefined) {
      // CDATA
      current.text += match[1];
    } else if (match[3] !== undefined) {
      const isClosing = match[2] === '/';
      const tagName = match[3];
      const attrStr = match[4] || '';
      const isSelfClosing = match[5] === '/';

      if (isClosing) {
        if (stack.length > 1) {
          stack.pop();
        }
      } else {
        const localName = tagName.includes(':') ? tagName.split(':').pop() || tagName : tagName;
        const node: XmlNode = {
          name: tagName,
          localName,
          attrs: parseAttributes(attrStr),
          children: [],
          text: '',
        };
        current.children.push(node);
        if (!isSelfClosing) {
          stack.push(node);
        }
      }
    } else if (match[6] !== undefined) {
      current.text += decodeXmlEntities(match[6]);
    }
  }

  return root.children[0] ?? root;
}

export function findDescendants(node: XmlNode, localName: string): XmlNode[] {
  const results: XmlNode[] = [];
  for (const child of node.children) {
    if (child.localName === localName) results.push(child);
    results.push(...findDescendants(child, localName));
  }
  return results;
}

export function findChild(node: XmlNode, localName: string): XmlNode | undefined {
  return node.children.find((c) => c.localName === localName);
}

export function collectText(node: XmlNode): string {
  let out = node.text;
  for (const child of node.children) {
    out += collectText(child);
  }
  return out;
}

/**
 * Normalizes Unicode text to WinAnsi-safe ASCII/Latin-1 characters for pdf-lib StandardFonts.
 */
export function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u25CF\u25CB\u25AA]/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

/**
 * Wraps text accurately using pdf-lib font width measurements.
 */
export function wrapTextToLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitizeWinAnsi(text).replace(/\r\n/g, '\n');
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        // Handle single very long word by character splitting
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}
