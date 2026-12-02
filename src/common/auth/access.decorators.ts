// src/common/auth/access.decorators.ts
//
// How a route opts out of, or narrows, the global AccessGuard.
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'access:public';
export const ACTS_AS = 'access:actsAs';
export const SKIP_ORG_CHECK = 'access:skipOrgCheck';

/** No login needed (signup, login, public artifact links, lead form…). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * The route acts as the user named in these URL params: each must be the
 * signed-in user. With { any: true }, at least one must be (a conversation
 * between :user1 and :user2).
 */
export const ActsAs = (
  params: string | string[],
  opts: { any?: boolean } = {},
) =>
  SetMetadata(ACTS_AS, {
    params: Array.isArray(params) ? params : [params],
    any: !!opts.any,
  });

/** Don't require membership of :orgId (e.g. joining it). */
export const SkipOrgCheck = () => SetMetadata(SKIP_ORG_CHECK, true);
