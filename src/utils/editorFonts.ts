const EDITOR_FONTS_ID = 'lucohire-editor-fonts';
const EDITOR_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&family=Open+Sans:wght@400;700&family=Lato:wght@400;700&family=Montserrat:wght@400;700&family=Nunito:wght@400;700&family=Raleway:wght@400;700&family=DM+Sans:wght@400;700&family=Oswald:wght@400;700&family=Playfair+Display:wght@400;700&family=Merriweather:wght@400;700&family=Lora:wght@400;700&family=Pacifico&family=Caveat:wght@400;700&family=EB+Garamond:wght@400;700&display=swap';

const SECONDARY_FONTS_ID = 'lucohire-secondary-fonts';
const SECONDARY_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&family=Poppins:wght@600;700&display=swap';

function injectFontLink(id: string, href: string): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

export function loadEditorFonts(): void {
  injectFontLink(EDITOR_FONTS_ID, EDITOR_FONTS_HREF);
}

export function loadSecondaryFonts(): void {
  injectFontLink(SECONDARY_FONTS_ID, SECONDARY_FONTS_HREF);
}
