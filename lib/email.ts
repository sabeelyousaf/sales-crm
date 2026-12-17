import nodemailer from 'nodemailer'

const fromAddress = process.env.EMAIL
const fromPassword = process.env.PASSWORD

if (!fromAddress || !fromPassword) {
  // In dev we just log a warning; emails will no-op.
  console.warn('EMAIL or PASSWORD env vars are missing – email sending will be disabled.')
}

export const mailer =
  fromAddress && fromPassword
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: fromAddress,
          pass: fromPassword,
        },
      })
    : null

export function buildOtpEmailHtml(otp: string) {
  return `
  <!DOCTYPE html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>Insurance CareRCM Password Reset</title>
      <style>
        body {
          margin: 0;
          padding: 0;
          background-color: #f3f4f6;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        }
        .wrapper {
          width: 100%;
          table-layout: fixed;
          background-color: #f3f4f6;
          padding: 24px 8px;
        }
        .main {
          max-width: 480px;
          margin: 0 auto;
          background-color: #ffffff;
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 12px 30px rgba(15, 23, 42, 0.12);
        }
        .header {
          padding: 20px 24px;
          background: linear-gradient(135deg, #2f4058, #557a8e);
          color: #f9fafb;
        }
        .brand {
          font-weight: 700;
          letter-spacing: 0.05em;
          font-size: 11px;
          text-transform: uppercase;
          opacity: 0.9;
        }
        .title {
          margin-top: 6px;
          font-size: 20px;
          font-weight: 600;
        }
        .content {
          padding: 20px 24px 24px 24px;
          color: #111827;
        }
        .paragraph {
          font-size: 14px;
          line-height: 1.6;
          margin: 0 0 12px 0;
          color: #4b5563;
        }
        .otp-box {
          margin: 20px auto;
          display: inline-block;
          padding: 12px 20px;
          border-radius: 999px;
          border: 1px solid rgba(37, 99, 235, 0.2);
          background-color: #eff6ff;
          letter-spacing: 0.35em;
          font-size: 18px;
          font-weight: 600;
          color: #2f4058;
        }
        .muted {
          font-size: 12px;
          color: #9ca3af;
          margin-top: 8px;
        }
        .footer {
          padding: 16px 24px 20px 24px;
          font-size: 11px;
          color: #9ca3af;
          text-align: center;
        }
        .btn {
          display: inline-block;
          margin: 16px 0;
          padding: 12px 24px;
          background: linear-gradient(135deg, #2f4058, #557a8e);
          color: #ffffff !important;
          text-decoration: none;
          border-radius: 8px;
          font-weight: 600;
          font-size: 14px;
        }
        .credential-box {
          margin: 12px 0;
          padding: 12px 16px;
          background: #f3f4f6;
          border-radius: 8px;
          font-size: 14px;
          color: #111827;
        }
        .credential-box strong { color: #2f4058; }
        @media (max-width: 600px) {
          .main {
            border-radius: 12px;
          }
          .header, .content, .footer {
            padding-left: 16px;
            padding-right: 16px;
          }
          .otp-box {
            width: 100%;
            text-align: center;
            letter-spacing: 0.5em;
          }
        }
      </style>
    </head>
    <body>
      <div class="wrapper">
        <div class="main">
          <div class="header">
            <div class="brand">SALES CRM</div>
            <div class="title">Password reset code</div>
          </div>
          <div class="content">
            <p class="paragraph">
              You requested to reset your Insurance CareRCM account password. Use the one‑time
              code below to complete the reset. This code is valid for the next
              <strong>15 minutes</strong>.
            </p>
            <div style="text-align:center;">
              <div class="otp-box">${otp}</div>
            </div>
            <p class="paragraph">
              If you did not request this change, you can safely ignore this email.
              Your password will remain unchanged.
            </p>
            <p class="muted">
              For security reasons, never share this code with anyone.
            </p>
          </div>
          <div class="footer">
            © ${new Date().getFullYear()} Insurance CareRCM. All rights reserved.
          </div>
        </div>
      </div>
    </body>
  </html>
  `
}

export function buildUserCredentialsEmailHtml(
  userEmail: string,
  password: string,
  loginUrl: string,
) {
  return `
  <!DOCTYPE html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>Insurance CareRCM – Your account</title>
      <style>
        body { margin: 0; padding: 0; background-color: #f3f4f6; font-family: system-ui, sans-serif; }
        .wrapper { width: 100%; background-color: #f3f4f6; padding: 24px 8px; }
        .main { max-width: 480px; margin: 0 auto; background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 30px rgba(15,23,42,0.12); }
        .header { padding: 20px 24px; background: linear-gradient(135deg, #2f4058, #557a8e); color: #f9fafb; }
        .brand { font-weight: 700; letter-spacing: 0.05em; font-size: 11px; text-transform: uppercase; opacity: 0.9; }
        .title { margin-top: 6px; font-size: 20px; font-weight: 600; }
        .content { padding: 20px 24px 24px; color: #111827; }
        .paragraph { font-size: 14px; line-height: 1.6; margin: 0 0 12px 0; color: #4b5563; }
        .credential-box { margin: 12px 0; padding: 12px 16px; background: #f3f4f6; border-radius: 8px; font-size: 14px; color: #111827; }
        .credential-box strong { color: #2f4058; }
        .btn { display: inline-block; margin: 16px 0; padding: 12px 24px; background: linear-gradient(135deg, #2f4058, #557a8e); color: #ffffff !important; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; }
        .footer { padding: 16px 24px 20px; font-size: 11px; color: #9ca3af; text-align: center; }
      </style>
    </head>
    <body>
      <div class="wrapper">
        <div class="main">
          <div class="header">
            <div class="brand">Insurance CareRCM</div>
            <div class="title">Your account</div>
          </div>
          <div class="content">
            <p class="paragraph">An administrator has created an account for you. Use the credentials below to sign in to the Insurance CareRCM web portal.</p>
            <div class="credential-box">
              <strong>Email:</strong> ${userEmail}<br/>
              <strong>Password:</strong> ${password}
            </div>
            <p class="paragraph">Click the button below to open the login page and sign in.</p>
            <p style="text-align: center;">
              <a href="${loginUrl}" class="btn">Log in to Insurance CareRCM</a>
            </p>
            <p class="paragraph" style="font-size: 12px; color: #9ca3af;">For security, change your password after your first login if the system allows it. Do not share these credentials with anyone.</p>
          </div>
          <div class="footer">© ${new Date().getFullYear()} Insurance CareRCM. All rights reserved.</div>
        </div>
      </div>
    </body>
  </html>
  `
}

