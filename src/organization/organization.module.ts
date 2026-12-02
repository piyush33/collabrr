// src/organization/organization.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Organization } from './organization.entity';
import { OrganizationMember } from './organization-member.entity';
import { ProfileUser } from 'src/profileusers/profileuser.entity';
import { OrganizationService } from './organization.service';
import { OrganizationController } from './organization.controller';
import { UsersModule } from 'src/users/users.module';
import { OrgMembersService } from './org-members.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Organization, OrganizationMember, ProfileUser]),
    UsersModule,
  ],
  controllers: [OrganizationController],
  providers: [OrganizationService, OrgMembersService],
  exports: [OrganizationService],
})
export class OrganizationModule {}
