// Languages and the fixed messages (welcome, help, stop...).
//
// The line answers in ANY language someone writes in. The five below are the
// ones with keywords and fixed messages queued for native review first.
//
// English is the source text. Spanish ships as a draft. Somali, Hmong and
// S'gaw Karen have no hand-written text here on purpose: until a native
// speaker reviews a translation and saves it in the operator desk, the service
// machine-translates the English and labels it as machine-translated. A wrong
// hand-written Karen sentence is worse than an honest machine one.

export const LANGS = {
  en: { name: "English", native: "English", keywords: ["ENGLISH"] },
  es: { name: "Spanish", native: "Español", keywords: ["ESPANOL", "ESPAÑOL", "SPANISH"] },
  so: { name: "Somali", native: "Af-Soomaali", keywords: ["SOOMAALI", "SOMALI", "AF-SOOMAALI"] },
  hmn: { name: "Hmong", native: "Hmoob", keywords: ["HMOOB", "HMONG"] },
  ksw: { name: "S'gaw Karen", native: "ကညီ", keywords: ["KAREN", "KANYAW", "ကညီ", "SGAW"] },
};

// One line, in each language's own name, so a reader can find theirs.
export const LANG_MENU =
  "Any language works. Español: ESPANOL · Af-Soomaali: SOOMAALI · Hmoob: HMOOB · ကညီ: KAREN";

// {name} is the service name. Keep each under ~300 characters (2 SMS segments).
export const MESSAGES = {
  en: {
    welcome:
      "{name}: You're in. Ask about anything worth noticing in {region} - what your city is about to decide, what got fixed, elections, deadlines, services, scams going around. We answer from official records and say so when we don't know. Reply STOP to opt out.",
    menu: "Ask in your own language. " + LANG_MENU,
    help:
      "{name}: civic information from official records, in your language. Ask a question in your own words. FORGET erases our conversation. STOP opts out. Msg&data rates may apply.",
    stop: "{name}: You're unsubscribed. Text JOIN to come back anytime.",
    forget: "Forgotten. Our conversation erases itself after 30 minutes anyway.",
    how:
      "We read official records and our newsroom's reporting, and answer only from them. An AI writes the reply. We keep no phone numbers. Conversations erase after 30 minutes.",
    fallback:
      "We don't know that one, and we don't guess. An editor will see your question so we can add it.",
    request_ack:
      "Got it. Every request helps decide what we cover next. We save the place name only, nothing about you.",
  },
  es: {
    welcome:
      "{name}: Ya está inscrito. Pregunte lo que vale la pena saber en {region}: lo que su ciudad o junta escolar va a decidir, fechas de elecciones, plazos, servicios. Respondemos con registros oficiales y decimos cuando no sabemos. Responda STOP para salir.",
    menu: "Pregunte en su idioma. " + LANG_MENU,
    help:
      "{name}: información cívica de registros oficiales, en su idioma. Haga su pregunta con sus propias palabras. FORGET borra la conversación. STOP para salir. Pueden aplicarse tarifas.",
    stop: "{name}: Ya no recibirá mensajes. Escriba JOIN para volver.",
    forget: "Borrado. La conversación se borra sola después de 30 minutos.",
    how:
      "Leemos registros oficiales y el periodismo de nuestra redacción, y respondemos solo con eso. Una IA escribe la respuesta. No guardamos números de teléfono.",
    fallback:
      "No sabemos esa respuesta y no adivinamos. Un editor verá su pregunta para agregarla.",
    request_ack:
      "Recibido. Cada pedido ayuda a decidir qué cubrimos. Solo guardamos el nombre del lugar.",
  },
  so: null,
  hmn: null,
  ksw: null,
};

// A readable name for any language code, for translation prompts and the desk.
export function langName(code) {
  if (LANGS[code]) return LANGS[code].name;
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code; } catch { return code; }
}

// True only for real language codes (ours, or ones Intl can name). Made-up
// codes from a manipulated reply never trigger translations or cache rows.
export function isKnownLang(code) {
  if (!/^[a-z]{2,3}$/.test(code || "")) return false;
  if (LANGS[code]) return true;
  try { const n = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(code); return !!n && n !== code; } catch { return false; }
}

export function langFromKeyword(upper) {
  for (const [code, l] of Object.entries(LANGS)) {
    if (l.keywords.includes(upper)) return code;
  }
  return null;
}

// Cheap first guess from the text itself, before any model call. Script
// detection is reliable; Latin-script languages fall back to markers.
export function guessLang(text) {
  if (/[က-႟]/.test(text)) return "ksw"; // Myanmar script (Karen)
  const t = " " + text.toLowerCase() + " ";
  if (/[ñ¿¡]| (qué|que|cuándo|cuando|dónde|donde|cómo|como|ayuda|hola|gracias|elecciones|votar) /.test(t)) return "es";
  if (/ (waa|maxaa|xaggee|goorma|sidee|codbixin|mahadsanid|iska warran|soo dhawoow) /.test(t)) return "so";
  if (/ (nyob zoo|koj|kuv|thaum twg|qhov twg|li cas|xaiv tsa|ua tsaug) /.test(t)) return "hmn";
  return null;
}
