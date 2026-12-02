import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { User } from './user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [UsersService],
  // No HTTP routes: users are created by /auth/signup and /auth/google only.
  // (POST /users saved any body, so anyone could overwrite any account.)
  controllers: [],
  exports: [UsersService],
})
export class UsersModule {}
