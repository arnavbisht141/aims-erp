import "server-only";
import { render, toPlainText } from "@react-email/render";
import type { ReactNode } from "react";

/**
 * Email templates as React components, rendered to HTML with @react-email/render. Inline styles
 * only (email clients ignore stylesheets). Kept deliberately plain: one accent, readable type.
 */
const ACCENT = "#C8401E";

function Layout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width" />
      </head>
      <body
        style={{
          margin: 0,
          background: "#F6F5F4",
          fontFamily: "Helvetica, Arial, sans-serif",
          color: "#1C1917",
        }}
      >
        <div style={{ display: "none", maxHeight: 0, overflow: "hidden" }}>{preview}</div>
        <table width="100%" cellPadding={0} cellSpacing={0} role="presentation">
          <tbody>
            <tr>
              <td align="center" style={{ padding: "32px 16px" }}>
                <table
                  width="100%"
                  style={{ maxWidth: 520 }}
                  cellPadding={0}
                  cellSpacing={0}
                  role="presentation"
                >
                  <tbody>
                    <tr>
                      <td style={{ paddingBottom: 16, fontWeight: 700, fontSize: 16, letterSpacing: -0.2 }}>
                        <span style={{ color: ACCENT }}>●</span> AIMS
                      </td>
                    </tr>
                    <tr>
                      <td
                        style={{
                          background: "#FFFFFF",
                          borderRadius: 12,
                          border: "1px solid #E7E5E4",
                          padding: 24,
                        }}
                      >
                        {children}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ paddingTop: 16, fontSize: 12, color: "#78716C" }}>
                        You get this because you're on the AIMS roster. Change email settings in the app under
                        Me → Settings.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}

function Button({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      style={{
        display: "inline-block",
        background: ACCENT,
        color: "#FFFFFF",
        textDecoration: "none",
        padding: "10px 16px",
        borderRadius: 8,
        fontWeight: 600,
        fontSize: 14,
      }}
    >
      {label}
    </a>
  );
}

export type NotificationEmail = { title: string; body?: string | null; link?: string | null };

export async function renderNotificationEmail(n: NotificationEmail, baseUrl: string) {
  const el = (
    <Layout preview={n.body ?? n.title}>
      <h1 style={{ fontSize: 20, lineHeight: "28px", margin: "0 0 8px" }}>{n.title}</h1>
      {n.body ? (
        <p style={{ fontSize: 15, lineHeight: "22px", margin: "0 0 20px", color: "#44403C" }}>{n.body}</p>
      ) : null}
      {n.link ? <Button href={new URL(n.link, baseUrl).toString()} label="Open in AIMS" /> : null}
    </Layout>
  );
  const html = await render(el);
  return { html, text: toPlainText(html) };
}

export type DigestItem = { title: string; body?: string | null; link?: string | null };

export async function renderDigestEmail(firstName: string, items: DigestItem[], baseUrl: string) {
  const el = (
    <Layout preview={`${items.length} things from AIMS today`}>
      <h1 style={{ fontSize: 20, lineHeight: "28px", margin: "0 0 4px" }}>
        Hey {firstName}, here's your day
      </h1>
      <p style={{ fontSize: 14, color: "#78716C", margin: "0 0 20px" }}>
        {items.length} {items.length === 1 ? "thing" : "things"} since yesterday.
      </p>
      {items.map((it, i) => (
        <div key={i} style={{ borderTop: "1px solid #E7E5E4", padding: "12px 0" }}>
          {it.link ? (
            <a
              href={new URL(it.link, baseUrl).toString()}
              style={{ color: "#1C1917", fontWeight: 600, fontSize: 15 }}
            >
              {it.title}
            </a>
          ) : (
            <span style={{ fontWeight: 600, fontSize: 15 }}>{it.title}</span>
          )}
          {it.body ? <div style={{ fontSize: 14, color: "#57534E", marginTop: 2 }}>{it.body}</div> : null}
        </div>
      ))}
      <div style={{ paddingTop: 12 }}>
        <Button href={baseUrl} label="Open AIMS" />
      </div>
    </Layout>
  );
  const html = await render(el);
  return { html, text: toPlainText(html) };
}
