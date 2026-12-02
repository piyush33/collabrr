import { ConfigService } from '@nestjs/config';
export declare class MailService {
    private readonly cfg;
    private readonly log;
    private readonly client;
    constructor(cfg: ConfigService);
    appOrigin(): string;
    send(to: string, subject: string, intro: string, cta: {
        label: string;
        url: string;
    }): Promise<void>;
}
