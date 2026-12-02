import { Entity, Column, PrimaryGeneratedColumn } from 'typeorm';

@Entity()
export class User {
    @PrimaryGeneratedColumn()
    id: number;

    @Column()
    name: string;

    @Column({ unique: true })
    username: string;

    @Column({ unique: true })
    email: string;

    @Column({ nullable: true })
    password: string;

    /** When the person proved they own `email` (link, or Google). */
    @Column({ type: 'timestamptz', nullable: true })
    emailVerifiedAt: Date | null;

    /** sha256 of the pending verification link's token, and when it lapses. */
    @Column({ type: 'varchar', length: 64, nullable: true, select: false })
    verifyTokenHash: string | null;

    @Column({ type: 'timestamptz', nullable: true, select: false })
    verifyTokenExpires: Date | null;
}
