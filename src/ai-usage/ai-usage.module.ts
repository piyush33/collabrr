// src/ai-usage/ai-usage.module.ts
import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiOrgPlan, AiUsageEvent } from './ai-usage.entities';
import { AiUsageController } from './ai-usage.controller';
import { AiUsageService } from './ai-usage.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AiUsageEvent, AiOrgPlan])],
  controllers: [AiUsageController],
  providers: [AiUsageService],
  exports: [AiUsageService],
})
export class AiUsageModule {}
