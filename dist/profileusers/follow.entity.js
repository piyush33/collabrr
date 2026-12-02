"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Follow = void 0;
const typeorm_1 = require("typeorm");
const profileuser_entity_1 = require("./profileuser.entity");
const organization_entity_1 = require("../organization/organization.entity");
let Follow = class Follow {
};
exports.Follow = Follow;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], Follow.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => organization_entity_1.Organization, { onDelete: 'CASCADE', nullable: false }),
    __metadata("design:type", organization_entity_1.Organization)
], Follow.prototype, "organization", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => profileuser_entity_1.ProfileUser, { onDelete: 'CASCADE', nullable: false }),
    __metadata("design:type", profileuser_entity_1.ProfileUser)
], Follow.prototype, "follower", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => profileuser_entity_1.ProfileUser, { onDelete: 'CASCADE', nullable: false }),
    __metadata("design:type", profileuser_entity_1.ProfileUser)
], Follow.prototype, "followee", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ type: 'timestamptz' }),
    __metadata("design:type", Date)
], Follow.prototype, "createdAt", void 0);
exports.Follow = Follow = __decorate([
    (0, typeorm_1.Entity)(),
    (0, typeorm_1.Unique)('uq_follow_pair', ['organization', 'follower', 'followee']),
    (0, typeorm_1.Check)('ck_follow_not_self', '"followerId" <> "followeeId"'),
    (0, typeorm_1.Index)('idx_follow_followee', ['organization', 'followee'])
], Follow);
//# sourceMappingURL=follow.entity.js.map