// The categories every workspace starts with (editable, and can be archived),
// and the icons and colours a category may use. The frontend maps these
// names to its own icon components and palette.
import type { PhaseModel } from './org-category.entity';

export const CATEGORY_ICONS = [
  'building',
  'target',
  'code',
  'megaphone',
  'palette',
  'map-pin',
  'file-text',
  'settings',
  'calendar',
  'database',
  'folder',
  'lightbulb',
  'users',
  'rocket',
  'flag',
  'briefcase',
  'heart',
  'shield',
  'chart',
  'globe',
  'book',
  'wrench',
  'star',
  'layers',
  'scale',
  'handshake',
  'graduation-cap',
  'truck',
] as const;

export const CATEGORY_COLORS = [
  'slate',
  'amber',
  'orange',
  'red',
  'pink',
  'purple',
  'indigo',
  'blue',
  'cyan',
  'teal',
  'emerald',
  'lime',
] as const;

export type CategorySeed = {
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  phaseModel: PhaseModel;
};

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  {
    slug: 'company-os',
    name: 'Company OS',
    description: 'Company-wide processes and operations',
    icon: 'building',
    color: 'amber',
    phaseModel: 'phases',
  },
  {
    slug: 'product',
    name: 'Product',
    description: 'Product development and strategy',
    icon: 'target',
    color: 'blue',
    phaseModel: 'phases',
  },
  {
    slug: 'roadmap',
    name: 'Roadmap',
    description: 'Strategic planning and roadmaps',
    icon: 'map-pin',
    color: 'indigo',
    phaseModel: 'roadmap',
  },
  {
    slug: 'docs',
    name: 'Documentation',
    description: 'Technical and process documentation',
    icon: 'file-text',
    color: 'slate',
    phaseModel: 'phases',
  },
  {
    slug: 'engineering',
    name: 'Engineering',
    description: 'Technical discussions and architecture',
    icon: 'code',
    color: 'red',
    phaseModel: 'phases',
  },
  {
    slug: 'marketing',
    name: 'Marketing',
    description: 'Marketing campaigns and strategies',
    icon: 'megaphone',
    color: 'orange',
    phaseModel: 'phases',
  },
  {
    slug: 'design',
    name: 'Design',
    description: 'Design systems and creative work',
    icon: 'palette',
    color: 'purple',
    phaseModel: 'phases',
  },
  {
    slug: 'operations',
    name: 'Operations',
    description: 'Business operations and workflows',
    icon: 'settings',
    color: 'emerald',
    phaseModel: 'phases',
  },
  {
    slug: 'meetings',
    name: 'Meetings',
    description: 'Meeting notes and collaborative sessions',
    icon: 'calendar',
    color: 'cyan',
    phaseModel: 'phases',
  },
  {
    slug: 'data',
    name: 'Data & Analytics',
    description: 'Data analysis and reporting',
    icon: 'database',
    color: 'pink',
    phaseModel: 'phases',
  },
];
