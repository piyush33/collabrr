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
    fromLayer: number | null;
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
    influence?: {
        status: string;
        influences: {
            cardId: number;
            level: 1 | 2 | 3;
            how: string;
        }[];
    } | null;
};
export declare const RIPPLE_WEIGHTS: {
    samePhase: number;
    otherPhase: number;
    otherSpace: number;
    decisive: number;
    shaped: number;
    informed: number;
};
export declare const LEVEL_NAME: {
    readonly 3: "decisive";
    readonly 2: "shaped";
    readonly 1: "informed";
};
export declare function ripples(mine: CardRow[], subjectId: number, edges: EdgeRow[], decisions: DecisionRow[]): {
    total: number;
    citations: {
        samePhase: number;
        otherPhase: number;
        otherSpace: number;
    };
    decisions: {
        count: number;
        decisive: number;
        shaped: number;
        informed: number;
        reading: number;
        list: {
            question: string;
            level: 1 | 2 | 3;
            how: string | null;
            cardId: number;
            byAi: boolean;
        }[];
    };
    top: {
        id: number;
        title: string;
        space: string;
        layerId: number;
        reach: {
            samePhase: number;
            otherPhase: number;
            otherSpace: number;
        };
        decisions: number;
        how: string;
        ripples: number;
    }[];
    weights: {
        samePhase: number;
        otherPhase: number;
        otherSpace: number;
        decisive: number;
        shaped: number;
        informed: number;
    };
};
export declare function orgRipples(cards: (CardRow & {
    author: number;
})[], edges: EdgeRow[], decisions: {
    influences: {
        cardId: number;
        level: 1 | 2 | 3;
    }[];
}[]): Map<number, number>;
export declare function standing(totals: Map<number, number>, contributors: Set<number>, subjectId: number): {
    label: string;
    moreThan: number;
    contributors: number;
};
