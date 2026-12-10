export type PersonaId = 'explorer' | 'challenger' | 'investigator' | 'experimenter' | 'synthesizer' | 'builder' | 'chronicler';
export declare const PERSONAS: Record<PersonaId, {
    name: string;
    blurb: string;
}>;
export declare const ROLE_TOTAL: number;
export declare const PHASE_TOTAL = 8;
export type CardRow = {
    id: number;
    title: string | null;
    roles: string[] | null;
    phase: string | null;
    layerId: number | null;
    space: string | null;
};
export declare function persona(cards: CardRow[]): {
    id: PersonaId;
    name: string;
    blurb: string;
    secondary: {
        id: PersonaId;
        name: string;
    };
    shape: {
        id: PersonaId;
        name: string;
        share: number;
    }[];
    range: {
        roles: number;
        rolesTotal: number;
        phases: number;
        phasesTotal: number;
    };
    typedCards: number;
    minCards: number;
};
export declare function velocity(byWeekAgo: {
    wk: number;
    n: number;
}[]): {
    perWeek: number;
    trend: string;
    weeks: number[];
    last4: number;
    total12: number;
};
export type EdgeRow = {
    fromId: number;
    fromUser: number;
    fromRoles: string[] | null;
    fromPhase: string | null;
    toId: number;
};
export type DecisionRow = {
    layerId: number;
    pointId: string;
    position: number | null;
    points: {
        id: string;
        question?: string;
        positions?: {
            stance?: string;
            cardIds?: number[];
        }[];
    }[] | null;
};
export declare const RIPPLE_WEIGHTS: {
    direct: number;
    intoDecision: number;
    further: number;
    decisionChosen: number;
    decisionWeighed: number;
};
export declare function ripples(mine: CardRow[], subjectId: number, edges: EdgeRow[], decisions: DecisionRow[]): {
    total: number;
    direct: number;
    intoDecision: number;
    further: number;
    decisions: {
        chosen: number;
        weighed: number;
        shaped: {
            question: string;
            chosen: boolean;
        }[];
    };
    top: {
        id: number;
        title: string;
        space: string;
        layerId: number;
        cited: number;
        decisions: number;
    }[];
    weights: {
        direct: number;
        intoDecision: number;
        further: number;
        decisionChosen: number;
        decisionWeighed: number;
    };
};
