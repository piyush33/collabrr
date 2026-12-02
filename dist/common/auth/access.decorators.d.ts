export declare const IS_PUBLIC = "access:public";
export declare const ACTS_AS = "access:actsAs";
export declare const SKIP_ORG_CHECK = "access:skipOrgCheck";
export declare const Public: () => import("@nestjs/common").CustomDecorator<string>;
export declare const ActsAs: (params: string | string[], opts?: {
    any?: boolean;
}) => import("@nestjs/common").CustomDecorator<string>;
export declare const SkipOrgCheck: () => import("@nestjs/common").CustomDecorator<string>;
