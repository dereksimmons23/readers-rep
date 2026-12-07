// Everything an operator changes to make the service theirs lives in
// readers-rep.config.js at the repo root. Any value can be overridden by an
// environment variable (wrangler.toml [vars]) of the matching name.
import SETTINGS from "../readers-rep.config.js";

export const settings = SETTINGS;

export function config(env = {}) {
  return {
    name: env.SERVICE_NAME || SETTINGS.serviceName,
    operator: env.OPERATOR_NAME || SETTINGS.operatorName,
    number: env.SMS_NUMBER || SETTINGS.smsNumber || "",
    // The operator's own reporting: where answers point when a topic goes deeper.
    partnerName: env.PARTNER_NAME || SETTINGS.partnerName || "",
    partnerUrl: env.PARTNER_URL || SETTINGS.partnerUrl || "",
    supportUrl: env.SUPPORT_URL || SETTINGS.supportUrl || "",
    contactEmail: env.CONTACT_EMAIL || SETTINGS.contactEmail || "",
    region: env.REGION || SETTINGS.region,
    model: env.MODEL || SETTINGS.model,
    timezone: env.TIMEZONE || SETTINGS.timezone,
    // Extra language codes (beyond the built-in ones) the operator allows for machine translation.
    translateLangs: String(env.TRANSLATE_LANGS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
  };
}
