import DOMPurify from 'isomorphic-dompurify';

const SVG_FORBID_TAGS = [
  'script',
  'foreignObject',
  'foreignobject',
  'style',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'animate',
  'animateMotion',
  'animatemotion',
  'animateTransform',
  'animatetransform',
  'set',
  'image',
  'use',
];

const SVG_FORBID_ATTR = [
  'href',
  'xlink:href',
  'style',
  'formaction',
  'onload',
  'onerror',
  'onclick',
  'onmouseover',
  'onmouseenter',
  'onfocus',
  'onblur',
  'onbegin',
  'onend',
  'onrepeat',
];

/**
 * Sanitizes untrusted SVG markup via maintained DOMPurify SVG allowlisting,
 * blocking scripts, foreignObject, CSS injection, animation gadgets, and external hrefs.
 */
export function sanitizeSafeSvg(svg: string): string {
  if (!svg || typeof svg !== 'string') return '';
  const cleaned = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: SVG_FORBID_TAGS,
    FORBID_ATTR: SVG_FORBID_ATTR,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
  return String(cleaned).trim();
}
