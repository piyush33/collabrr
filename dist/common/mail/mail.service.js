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
exports.MailService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const resend_1 = require("resend");
let MailService = class MailService {
    constructor(cfg) {
        this.cfg = cfg;
        this.log = new common_1.Logger('Mail');
        const key = cfg.get('RESEND_API_KEY');
        this.client = key ? new resend_1.Resend(key) : null;
    }
    appOrigin() {
        return this.cfg.get('APP_ORIGIN') || 'https://collabrr.io';
    }
    async send(to, subject, intro, cta) {
        const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        const html = `
      <div style="font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:24px;color:#0d0e18">
        <h2 style="margin:0 0 12px;font-weight:700;">${esc(subject)}</h2>
        <p style="margin:0 0 20px;color:#333;line-height:1.5">${esc(intro)}</p>
        <p><a href="${esc(cta.url)}" style="background:#4f50ef;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;display:inline-block;font-weight:600">${esc(cta.label)}</a></p>
        <p style="margin-top:20px;color:#666;font-size:12px;">Or paste this link: ${esc(cta.url)}</p>
        <p style="margin-top:28px;color:#999;font-size:12px;">Collabrr</p>
      </div>`;
        if (!this.client) {
            this.log.log(`[dev] would email ${to}: ${subject} -> ${cta.url}`);
            return;
        }
        try {
            await this.client.emails.send({
                from: this.cfg.get('EMAIL_FROM') ||
                    'Collabrr <noreply@collabrr.io>',
                to,
                subject,
                html,
            });
        }
        catch (e) {
            this.log.error(`send failed: ${e.message}`);
        }
    }
};
exports.MailService = MailService;
exports.MailService = MailService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], MailService);
//# sourceMappingURL=mail.service.js.map