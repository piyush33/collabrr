import { type Block } from '../blocks';
import { type CardIn, type Msg } from './think-prompts';
export type ComposeDoc = {
    title?: string;
    description?: string;
    phase?: string;
    roleTypes?: string[];
    blocks?: unknown;
};
export type ComposeBody = {
    action?: 'chat' | 'autofill';
    category?: string;
    topic?: string;
    cards: CardIn[];
    images?: SpaceImage[];
    messages?: Msg[];
    doc?: ComposeDoc;
};
export type ComposeResult = {
    reply: string;
    blocks: Block[] | null;
    fields: {
        title?: string;
        description?: string;
        phase?: string;
        roleTypes?: string[];
    };
    imagesMade: number;
};
type SpaceImage = {
    id: number;
    url: string;
    title?: string;
};
export declare function compose(body: ComposeBody): Promise<ComposeResult>;
export {};
