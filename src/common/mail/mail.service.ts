// src/common/mail/mail.service.ts
//
// Sends transactional email through Resend (RESEND_API_KEY). Without a key
// (local runs) it logs what it would send instead.
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class MailService {
  private readonly log = new Logger('Mail');
  private readonly client: Resend | null;

  constructor(private readonly cfg: ConfigService) {
    const key = cfg.get<string>('RESEND_API_KEY');
    this.client = key ? new Resend(key) : null;
  }

  appOrigin() {
    return this.cfg.get<string>('APP_ORIGIN') || 'https://collabrr.io';
  }

  /** A plain branded email with one button. */
  async send(
    to: string,
    subject: string,
    intro: string,
    cta: { label: string; url: string },
  ) {
    const esc = (s: string) =>
      s.replace(
        /[&<>"]/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
      );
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
        from:
          this.cfg.get<string>('EMAIL_FROM') ||
          'Collabrr <noreply@collabrr.io>',
        to,
        subject,
        html,
      });
    } catch (e) {
      this.log.error(`send failed: ${(e as Error).message}`);
    }
  }
}
