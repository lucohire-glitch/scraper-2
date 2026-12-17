export type TemplateCategory =
  | 'Executive'
  | 'Modern'
  | 'Minimal'
  | 'Creative'
  | 'Two-Column'
  | 'Tech'
  | 'Classic'
  | 'Bold'
  | 'Academic'
  | 'Compact';

export type TemplateLayoutMode =
  | 'classic-single'
  | 'banner-top'
  | 'sidebar-left'
  | 'sidebar-right'
  | 'split-header'
  | 'editorial-serif'
  | 'accent-stripe'
  | 'boxed-cards'
  | 'minimal-clean'
  | 'timeline';

export interface ResumeTemplateSpec {
  id: string;
  name: string;
  category: TemplateCategory;
  layout: TemplateLayoutMode;
  primaryColor: string;
  accentColor: string;
  bgTint: string;
  fontStyle: 'sans' | 'serif' | 'mono';
  tag: string;
}

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'Executive',
  'Modern',
  'Minimal',
  'Creative',
  'Two-Column',
  'Tech',
  'Classic',
  'Bold',
  'Academic',
  'Compact',
];

const CATEGORY_LAYOUT_MAP: Record<TemplateCategory, { layout: TemplateLayoutMode; fontStyle: 'sans' | 'serif' | 'mono'; tag: string }> = {
  Executive: { layout: 'banner-top', fontStyle: 'serif', tag: 'Leadership' },
  Modern: { layout: 'split-header', fontStyle: 'sans', tag: 'Clean & Crisp' },
  Minimal: { layout: 'minimal-clean', fontStyle: 'sans', tag: 'ATS Safe' },
  Creative: { layout: 'accent-stripe', fontStyle: 'sans', tag: 'Standout' },
  'Two-Column': { layout: 'sidebar-left', fontStyle: 'sans', tag: 'Balanced' },
  Tech: { layout: 'sidebar-right', fontStyle: 'mono', tag: 'Engineering' },
  Classic: { layout: 'classic-single', fontStyle: 'serif', tag: 'Traditional' },
  Bold: { layout: 'boxed-cards', fontStyle: 'sans', tag: 'High Contrast' },
  Academic: { layout: 'editorial-serif', fontStyle: 'serif', tag: 'Research / Edu' },
  Compact: { layout: 'timeline', fontStyle: 'sans', tag: 'One-Page Fit' },
};

const PALETTES = [
  { label: 'Indigo Royal', primary: '#4A3AE0', accent: '#6D28D9', tint: '#F5F3FF' },
  { label: 'Midnight Navy', primary: '#1E3A8A', accent: '#2563EB', tint: '#EFF6FF' },
  { label: 'Emerald Slate', primary: '#065F46', accent: '#10B981', tint: '#ECFDF5' },
  { label: 'Charcoal Obsidian', primary: '#111827', accent: '#4B5563', tint: '#F9FAFB' },
  { label: 'Burgundy Wine', primary: '#881337', accent: '#E11D48', tint: '#FFF1F2' },
  { label: 'Deep Teal', primary: '#115E59', accent: '#0D9488', tint: '#F0FDFA' },
];

const VARIANT_NAMES: Record<TemplateCategory, string[]> = {
  Executive: ['Boardroom', 'Directorate', 'Chancellor', 'Summit', 'Prestige', 'Sovereign'],
  Modern: ['Horizon', 'Aether', 'Prism', 'Clarity', 'Vertex', 'Pulse'],
  Minimal: ['Nordic', 'Whisper', 'Swiss', 'Pure', 'Essential', 'FineLine'],
  Creative: ['Atelier', 'Canvas', 'Studio', 'Verve', 'Mosaic', 'Aura'],
  'Two-Column': ['SplitPro', 'Meridian', 'DuoFrame', 'Axis', 'Pillar', 'Bridge'],
  Tech: ['StackGrid', 'DevCore', 'Terminal', 'Silicon', 'Kernel', 'Vector'],
  Classic: ['Oxford', 'Harvard', 'Heritage', 'Chronicle', 'Windsor', 'Times'],
  Bold: ['Impact', 'Titan', 'Spark', 'Vanguard', 'Apex', 'Forge'],
  Academic: ['Scholar', 'Thesis', 'Fellowship', 'Campus', 'Provost', 'Archive'],
  Compact: ['OnePager', 'Sprint', 'MicroGrid', 'Digest', 'Streamline', 'Swift'],
};

/**
 * 60 unique resume design templates (6 curated colorways/styles × 10 categories)
 */
export const RESUME_TEMPLATES: ResumeTemplateSpec[] = TEMPLATE_CATEGORIES.flatMap((category, catIdx) => {
  const base = CATEGORY_LAYOUT_MAP[category];
  const names = VARIANT_NAMES[category];
  return names.map((variantName, pIdx) => {
    const pal = PALETTES[(catIdx + pIdx) % PALETTES.length];
    const num = catIdx * 6 + pIdx + 1;
    // Rotate secondary layout twists within every category so all 60 look distinct
    const layoutModes: TemplateLayoutMode[] = [
      base.layout,
      catIdx % 2 === 0 ? 'sidebar-left' : 'split-header',
      'accent-stripe',
      base.layout,
      'boxed-cards',
      'minimal-clean',
    ];
    return {
      id: `tpl-${String(num).padStart(2, '0')}`,
      name: `${variantName} (${pal.label.split(' ')[0]})`,
      category,
      layout: pIdx === 0 ? base.layout : layoutModes[pIdx % layoutModes.length],
      primaryColor: pal.primary,
      accentColor: pal.accent,
      bgTint: pal.tint,
      fontStyle: base.fontStyle,
      tag: `${category} · ${base.tag}`,
    };
  });
});
