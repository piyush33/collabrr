"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cardVisibleTo = void 0;
const cardVisibleTo = (h, u) => `(
  EXISTS (SELECT 1 FROM organization_member om WHERE om."organizationId" = ${h}."organizationId" AND om."userId" = ${u} AND om."isActive"
          AND (om.role <> 'guest' OR EXISTS (SELECT 1 FROM layer_member g WHERE g."layerId" = ${h}."layerId" AND g."userId" = ${u} AND g."isActive")))
  AND (${h}.privacy IS NOT TRUE OR ${h}."createdById" = ${u})
  AND (
    (${h}.visibility = 'org' AND (
       ${h}."layerId" IS NULL
       OR NOT EXISTS (SELECT 1 FROM linked_card_layer l WHERE l.id = ${h}."layerId" AND l."isLocked")
       OR EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = ${h}."layerId" AND lm."userId" = ${u} AND lm."isActive")
       OR ${h}."createdById" = ${u}))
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
exports.cardVisibleTo = cardVisibleTo;
//# sourceMappingURL=visibility.sql.js.map