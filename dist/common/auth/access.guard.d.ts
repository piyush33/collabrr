import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
declare const AccessGuard_base: import("@nestjs/passport").Type<import("@nestjs/passport").IAuthGuard>;
export declare class AccessGuard extends AccessGuard_base {
    private readonly reflector;
    private readonly db;
    constructor(reflector: Reflector, db: DataSource);
    private meta;
    canActivate(ctx: ExecutionContext): Promise<boolean>;
    private orgRole;
    private assertSpace;
}
export {};
