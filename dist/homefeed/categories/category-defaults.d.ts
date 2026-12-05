import type { PhaseModel } from './org-category.entity';
export declare const CATEGORY_ICONS: readonly ["building", "target", "code", "megaphone", "palette", "map-pin", "file-text", "settings", "calendar", "database", "folder", "lightbulb", "users", "rocket", "flag", "briefcase", "heart", "shield", "chart", "globe", "book", "wrench", "star", "layers", "scale", "handshake", "graduation-cap", "truck"];
export declare const CATEGORY_COLORS: readonly ["slate", "amber", "orange", "red", "pink", "purple", "indigo", "blue", "cyan", "teal", "emerald", "lime"];
export type CategorySeed = {
    slug: string;
    name: string;
    description: string;
    icon: string;
    color: string;
    phaseModel: PhaseModel;
};
export declare const DEFAULT_CATEGORIES: CategorySeed[];
