"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const secrets_1 = require("./secrets");
async function bootstrap() {
    await (0, secrets_1.loadSecrets)();
    const { AppModule } = await Promise.resolve().then(() => __importStar(require('./app.module')));
    const app = await core_1.NestFactory.create(AppModule);
    app.useBodyParser('json', { limit: '1mb' });
    app.enableCors({
        origin: (origin, cb) => {
            const allowlist = [
                'http://localhost:3000',
                'https://collabrr.io',
                'https://web.postman.co',
                'https://postman.com',
                ...(process.env.CORS_EXTRA_ORIGINS ?? '')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
            ];
            if (!origin || allowlist.includes(origin))
                return cb(null, true);
            return cb(new Error('Not allowed by CORS'));
        },
        methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
            'Content-Type',
            'Authorization',
            'X-Requested-With',
            'Origin',
            'Accept',
            'Access-Control-Request-Method',
            'Access-Control-Request-Headers',
            'X-Org-Id',
        ],
        credentials: false,
        maxAge: 86400,
    });
    await app.listen(Number(process.env.APP_PORT) || 3000);
}
bootstrap();
//# sourceMappingURL=main.js.map