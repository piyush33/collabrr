// src/common/visibility.sql.ts
//
// "Can user $U see card h?" as plain SQL, for places that work in raw SQL
// (notifications). Mirrors HomefeedService.applyVisibilityClause plus the
// guest rule: org members see org cards unless the space is locked (then
// only its active members: someone removed from a locked space loses it,
// their own cards in it included), private cards are the author's, team cards
// need the team (and its allowlist when there is one), layer cards need the
// space (or authorship while unlocked), and guests only see their spaces.
// `u` is a SQL expression for the viewer's profile_user id.
export const cardVisibleTo = (h: string, u: string) => `(
  EXISTS (SELECT 1 FROM organization_member om WHERE om."organizationId" = ${h}."organizationId" AND om."userId" = ${u} AND om."isActive"
          AND (om.role <> 'guest' OR EXISTS (SELECT 1 FROM layer_member g WHERE g."layerId" = ${h}."layerId" AND g."userId" = ${u} AND g."isActive")))
  AND (${h}.privacy IS NOT TRUE OR ${h}."createdById" = ${u})
  AND (
    (${h}.visibility = 'org' AND (
       ${h}."layerId" IS NULL
       OR NOT EXISTS (SELECT 1 FROM linked_card_layer l WHERE l.id = ${h}."layerId" AND l."isLocked")
       OR EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = ${h}."layerId" AND lm."userId" = ${u} AND lm."isActive")))
    OR (${h}.visibility = 'private' AND ${h}."createdById" = ${u})
    OR (${h}.visibility = 'team'
        AND EXISTS (SELECT 1 FROM team_member tm WHERE tm."teamId" = ${h}."teamId" AND tm."userId" = ${u} AND tm."isActive")
        AND (NOT EXISTS (SELECT 1 FROM team_card_access a WHERE a."homefeedId" = ${h}.id)
             OR EXISTS (SELECT 1 FROM team_card_access a WHERE a."homefeedId" = ${h}.id AND a."userId" = ${u})))
    OR (${h}.visibility = 'layer' AND (
         EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = ${h}."layerId" AND lm."userId" = ${u} AND lm."isActive")
         OR (${h}."createdById" = ${u} AND NOT EXISTS (SELECT 1 FROM linked_card_layer l WHERE l.id = ${h}."layerId" AND l."isLocked"))))
  )
)`;
