import { AuthService } from './auth.service';
import { User } from '../users/user.entity';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    login(req: any): Promise<{
        access_token: string;
        user: User;
        profileUser: import("../profileusers/profileuser.entity").ProfileUser;
    }>;
    signup(createUserDto: Partial<User>): Promise<User>;
    getProfile(req: any): any;
    me(req: any): Promise<{
        email: any;
        emailVerified: boolean;
    }>;
    sendVerification(req: any): Promise<{
        verified: boolean;
        sent?: undefined;
    } | {
        sent: boolean;
        verified?: undefined;
    }>;
    verify(token: string): Promise<{
        verified: boolean;
        email: any;
    }>;
    googleAuth(token: string): Promise<{
        access_token: string;
        user: User;
        profileUser: import("../profileusers/profileuser.entity").ProfileUser;
    }>;
}
