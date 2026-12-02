export declare class User {
    id: number;
    name: string;
    username: string;
    email: string;
    password: string;
    emailVerifiedAt: Date | null;
    verifyTokenHash: string | null;
    verifyTokenExpires: Date | null;
}
