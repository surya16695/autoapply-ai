import type { Rendered } from "./templates.ts";

export interface EmailMessage extends Rendered {
  to: string;
  from: string;
  /** Idempotency: SendGrid custom arg + our Notification.dedupeKey unique index. */
  dedupeKey: string;
  categories?: string[];
  listUnsubscribeUrl?: string;
}

export interface EmailSender {
  send(msg: EmailMessage): Promise<{ id?: string }>;
}

/** SendGrid v3 Mail Send via fetch (no SDK dependency). */
export class SendGridSender implements EmailSender {
  private apiKey: string;
  private fetchImpl: typeof fetch;
  constructor(apiKey: string, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }
  async send(m: EmailMessage) {
    const res = await this.fetchImpl("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: m.to }], custom_args: { dedupe_key: m.dedupeKey } }],
        from: parseFrom(m.from),
        subject: m.subject,
        content: [
          { type: "text/plain", value: m.text },
          { type: "text/html", value: m.html },
        ],
        categories: m.categories,
        headers: m.listUnsubscribeUrl
          ? { "List-Unsubscribe": `<${m.listUnsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
          : undefined,
        tracking_settings: { click_tracking: { enable: false } }, // keep job links readable and private
      }),
    });
    if (!res.ok) throw new Error(`sendgrid ${res.status}: ${await res.text()}`);
    return { id: res.headers.get("x-message-id") ?? undefined };
  }
}

/** Dev / test sender: logs to stdout. */
export class ConsoleSender implements EmailSender {
  sent: EmailMessage[] = [];
  async send(m: EmailMessage) {
    this.sent.push(m);
    console.log(`[email] to=${m.to} subject="${m.subject}"`);
    return { id: `console-${this.sent.length}` };
  }
}

export function parseFrom(from: string): { email: string; name?: string } {
  const m = from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || undefined, email: m[2] } : { email: from.trim() };
}
