const axios = require("axios");
const { renderEmailTemplate } = require("./emails/renderTemplate");

const EMAIL_REQUEST_TIMEOUT_MS = 10000;

/**
 * Builds plain-text and CSS-inlined HTML content for the signup verification email.
 */
function buildOtpEmailContent({ firstName, otp }) {
  const safeName = firstName ? String(firstName).trim() : "there";
  const subject = `${otp} is your AlgoMentor verification code`;
  const text = `Hi ${safeName},\n\nYour AlgoMentor verification code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.\n`;
  const html = renderEmailTemplate("otpVerification", {
    firstName: safeName,
    otp,
  });

  return { subject, text, html };
}

/**
 * Sends an email via Brevo's free-tier HTTP transactional API.
 */
async function sendViaBrevo({ to, subject, text, html }) {
  const senderEmail = process.env.EMAIL_FROM;
  if (!senderEmail) {
    throw new Error("EMAIL_FROM must be configured when using BREVO_API_KEY.");
  }

  await axios.post(
    "https://api.brevo.com/v3/smtp/email",
    {
      sender: {
        email: senderEmail,
        name: process.env.EMAIL_FROM_NAME || "AlgoMentor",
      },
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    },
    {
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "Content-Type": "application/json",
      },
      timeout: EMAIL_REQUEST_TIMEOUT_MS,
    }
  );
}

/**
 * Sends an email via Resend's free-tier HTTP API.
 */
async function sendViaResend({ to, subject, text, html }) {
  const senderEmail = process.env.EMAIL_FROM || "onboarding@resend.dev";
  const senderName = process.env.EMAIL_FROM_NAME || "AlgoMentor";

  await axios.post(
    "https://api.resend.com/emails",
    {
      from: `${senderName} <${senderEmail}>`,
      to: [to],
      subject,
      text,
      html,
    },
    {
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      timeout: EMAIL_REQUEST_TIMEOUT_MS,
    }
  );
}

/**
 * Dispatches a 6-digit OTP email using the configured free transactional email provider.
 * In non-production environments without provider keys, logs the OTP to the console for local testing.
 */
async function sendOtpEmail({ to, firstName, otp }) {
  const { subject, text, html } = buildOtpEmailContent({ firstName, otp });

  if (process.env.BREVO_API_KEY) {
    await sendViaBrevo({ to, subject, text, html });
    return { provider: "brevo" };
  }

  if (process.env.RESEND_API_KEY) {
    await sendViaResend({ to, subject, text, html });
    return { provider: "resend" };
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`\n[DEV EMAIL OTP] To: ${to} | Code: ${otp} (expires in 10m)\n`);
    return { provider: "console-dev" };
  }

  throw new Error(
    "Email provider is not configured. Set BREVO_API_KEY (and EMAIL_FROM) or RESEND_API_KEY."
  );
}

module.exports = {
  buildOtpEmailContent,
  sendOtpEmail,
};
