// A guest's invitation page, /rsvp/#c=<code> on the host's own website (docs/invitations/invitations.md). The website's
// server serves the page and passes its two calls on to the platform (scripts/invitations/rsvp-runtime.mjs):
//   load - the household's view: the card, the events they are invited to, the questions, and any reply they gave;
//   save - their reply, checked again by the platform against the invitation as the owner wrote it.
// The card shows first (public/ww-rsvp-card.js), the event itself where the host designed none; the details, what else the
// event says (its page's words and pictures, its menu or schedule: src/invitations/event-details.js) and the reply form
// follow once it is open, so this one page is all a guest needs, with no login. Everything a guest
// reads here is in their language (English, Turkish or Spanish), with the host's own words as the host wrote them.
// The code stays in the address after #, which no server sees, so the link can be shared within the household. A guest
// with no link (a printed invitation, or a link cut short) types the code from their invitation instead, and one who
// was sent someone else's link is told whose it is and can type their own ("Not you?").
// A household shares one link, so each save carries the version of the reply it started from; if someone else in the
// household changed it meanwhile, the platform keeps theirs and the page shows it before this guest changes it again.
import { cardLook, cardWords, dayWords, drawCard, eventWhen } from "/ww-rsvp-card.js";

const WORDS = {
  en: {
    enterCode: "Enter the code from your invitation.", codeLabel: "Invitation code", codeButton: "Open",
    title: "Invitation", opening: "Opening your invitation…", open: "Open your invitation", again: "Play the card again",
    badLink: "This invitation link doesn't work. Please use the whole link from your invitation.",
    notOpen: "This invitation isn't open yet. Please come back soon.", busy: "Please wait a moment and try again.",
    unavailable: "Your invitation can't be opened just now. Please try again in a minute.",
    details: "Details", about: "About the event", goReply: "Reply", map: "Map", replyBy: (day) => `Please reply by ${day}.`, yourReply: "Your reply", whoComing: "Who will attend?",
    accept: "Will attend", decline: "Can't attend", yourGuest: "Your guest", guestName: "Your guest's name",
    questions: "A few questions", optional: "optional", choose: "Choose…",
    message: "A note to the hosts", address: "Your mailing address", sitNear: "Anyone you'd like to sit near?", place: (where) => `Your place: ${where}`,
    line1: "Address", line2: "Apartment, suite", city: "City", region: "State or region", postalCode: "Postal code", country: "Country",
    send: "Send reply", update: "Update reply", sending: "Sending…", thanks: "Thank you! Your reply is saved.", change: "Change reply",
    pick: (name, event) => `${name} – ${event}: please choose an answer.`, required: (label) => `Please answer: ${label}`,
    needName: "Please write your guest's name.", failed: "Your reply couldn't be sent. Please try again.",
    closed: "Replies are closed. If something has changed, please get in touch with the hosts.", nothingYet: "You haven't replied yet.", yes: "Yes", no: "No",
    forYou: (label) => `This invitation is for ${label}.`, notYou: "Not you?",
    changed: "Someone in your household changed this reply a moment ago. Here it is now; change it again if you need to."
  },
  tr: {
    enterCode: "Davetiyenizdeki kodu girin.", codeLabel: "Davetiye kodu", codeButton: "Aç",
    title: "Davetiye", opening: "Davetiyeniz açılıyor…", open: "Davetiyenizi açın", again: "Kartı yeniden oynat",
    badLink: "Bu davetiye bağlantısı çalışmıyor. Lütfen davetiyenizdeki bağlantının tamamını kullanın.",
    notOpen: "Bu davetiye henüz yanıtlara açık değil. Lütfen daha sonra tekrar bakın.", busy: "Lütfen biraz bekleyip tekrar deneyin.",
    unavailable: "Davetiyeniz şu anda açılamıyor. Lütfen bir dakika sonra tekrar deneyin.",
    details: "Ayrıntılar", about: "Etkinlik hakkında", goReply: "Yanıtla", map: "Harita", replyBy: (day) => `Lütfen ${day} tarihine kadar yanıt verin.`, yourReply: "Yanıtınız", whoComing: "Kimler katılacak?",
    accept: "Katılacak", decline: "Katılamayacak", yourGuest: "Misafiriniz", guestName: "Misafirinizin adı",
    questions: "Birkaç soru", optional: "isteğe bağlı", choose: "Seçin…",
    message: "Ev sahiplerine bir not", address: "Posta adresiniz", sitNear: "Yanında oturmak istediğiniz biri var mı?", place: (where) => `Yeriniz: ${where}`,
    line1: "Adres", line2: "Daire, kat", city: "Şehir", region: "İl / bölge", postalCode: "Posta kodu", country: "Ülke",
    send: "Yanıtı gönder", update: "Yanıtı güncelle", sending: "Gönderiliyor…", thanks: "Teşekkürler! Yanıtınız kaydedildi.", change: "Yanıtı değiştir",
    pick: (name, event) => `${name} – ${event}: lütfen bir yanıt seçin.`, required: (label) => `Lütfen yanıtlayın: ${label}`,
    needName: "Lütfen misafirinizin adını yazın.", failed: "Yanıtınız gönderilemedi. Lütfen tekrar deneyin.",
    closed: "Yanıtlar kapandı. Bir değişiklik varsa lütfen ev sahipleriyle iletişime geçin.", nothingYet: "Henüz yanıt vermediniz.", yes: "Evet", no: "Hayır",
    forYou: (label) => `Bu davetiye ${label} için.`, notYou: "Siz değil misiniz?",
    changed: "Hanenizden biri bu yanıtı az önce değiştirdi. Güncel hâli aşağıda; gerekirse yeniden değiştirebilirsiniz."
  },
  es: {
    enterCode: "Escribe el código de tu invitación.", codeLabel: "Código de invitación", codeButton: "Abrir",
    title: "Invitación", opening: "Abriendo tu invitación…", open: "Abre tu invitación", again: "Ver la tarjeta otra vez",
    badLink: "Este enlace de invitación no funciona. Usa el enlace completo de tu invitación.",
    notOpen: "Esta invitación aún no está abierta. Vuelve pronto.", busy: "Espera un momento y vuelve a intentarlo.",
    unavailable: "Tu invitación no se puede abrir ahora mismo. Inténtalo de nuevo en un minuto.",
    details: "Detalles", about: "Sobre el evento", goReply: "Responder", map: "Mapa", replyBy: (day) => `Por favor, responde antes del ${day}.`, yourReply: "Tu respuesta", whoComing: "¿Quién asistirá?",
    accept: "Asistirá", decline: "No podrá asistir", yourGuest: "Tu invitado", guestName: "Nombre de tu invitado",
    questions: "Algunas preguntas", optional: "opcional", choose: "Elige…",
    message: "Una nota para los anfitriones", address: "Tu dirección postal", sitNear: "¿Hay alguien junto a quien quieras sentarte?", place: (where) => `Tu sitio: ${where}`,
    line1: "Dirección", line2: "Piso, apartamento", city: "Ciudad", region: "Provincia o región", postalCode: "Código postal", country: "País",
    send: "Enviar respuesta", update: "Actualizar respuesta", sending: "Enviando…", thanks: "¡Gracias! Tu respuesta se ha guardado.", change: "Cambiar respuesta",
    pick: (name, event) => `${name} – ${event}: elige una respuesta.`, required: (label) => `Por favor, responde: ${label}`,
    needName: "Escribe el nombre de tu invitado.", failed: "No se pudo enviar tu respuesta. Inténtalo de nuevo.",
    closed: "Las respuestas están cerradas. Si algo ha cambiado, ponte en contacto con los anfitriones.", nothingYet: "Todavía no has respondido.", yes: "Sí", no: "No",
    forYou: (label) => `Esta invitación es para ${label}.`, notYou: "¿No eres tú?",
    changed: "Alguien de tu hogar acaba de cambiar esta respuesta. Aquí está como quedó; cámbiala otra vez si lo necesitas."
  }
};
const LANGUAGE_NAMES = { en: "English", tr: "Türkçe", es: "Español" };
const KEY = "ww-rsvp-code";
const root = document.querySelector("[data-ww-rsvp]");
const siteName = root?.dataset.siteName || "";
// The owner's look at this page (public/collections/send-invitations.js guestPagePreview): the same page, given its view, sending nothing.
const looking = root?.hasAttribute("data-preview") === true;
let language = (navigator.language || "en").slice(0, 2).toLowerCase();
if (!WORDS[language]) language = "en";
const t = () => WORDS[language] || WORDS.en;
let view = null, code = "", card = null, draft = null, editing = false, opened = false;

// A question and its answer on one line: "Meal: Fish", but "Which meal would you like? Fish".
const answerLine = (label, value) => (/[?:]\s*$/.test(label) ? `${label.trim()} ${value}` : `${label}: ${value}`);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) if (child != null && child !== false && child !== "") node.append(child);
  return node;
}
const paragraphs = (text) => String(text || "").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean).map((part) => el("p", {}, part));

function readCode() {
  const given = new URLSearchParams(location.hash.slice(1)).get("c") || "";
  if (given) { keep(given); return given.trim(); }
  try { return (sessionStorage.getItem(KEY) || "").trim(); } catch { return ""; }
}
function keep(value) { try { sessionStorage.setItem(KEY, value); } catch { /* a private window keeps nothing */ } }
// Codes are printed in groups and read aloud, so spaces, dashes and case don't matter (the platform reads them the same way).
const tidyCode = (value) => String(value || "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 12);

// No code, or one that doesn't work: a box to type the one from the invitation.
function askCode(problem = "") {
  const words = t();
  document.documentElement.lang = language;
  const input = el("input", { id: "wwr-code", type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "20", "aria-describedby": "wwr-code-note" });
  const error = el("p", { class: "wwr-error", role: "alert" }, problem);
  const box = el("form", { class: "wwr-panel wwr-form wwr-code", novalidate: true },
    el("p", { id: "wwr-code-note" }, words.enterCode),
    el("div", { class: "wwr-field" }, el("label", { for: "wwr-code" }, words.codeLabel), input), error,
    el("button", { type: "submit", class: "wwr-button" }, words.codeButton));
  box.addEventListener("submit", (event) => {
    event.preventDefault();
    const typed = tidyCode(input.value);
    if (typed.length !== 12) { error.textContent = words.badLink; input.focus(); return; }
    code = typed; keep(typed);
    history.replaceState(null, "", `${location.pathname}${location.search}#c=${typed}`);
    start();
  });
  root.replaceChildren(box);
  input.focus();
}

async function call(action, extra = {}) {
  const response = await fetch(`/api/rsvp/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, ...extra }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || t().unavailable), { status: response.status, body });
  return body;
}

// A reply that doesn't get through (a phone between signals, a server a moment away) is sent once more after a pause.
// The save carries the version the guest saw, so a first try that did arrive can't be written twice.
async function saveReply(reply) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call("save", { reply, version: view.guest.version || "" });
    } catch (failure) {
      const passing = !failure.status || [502, 503, 504].includes(failure.status);
      if (attempt > 1 || !passing) throw failure;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
}
// Whether a saved reply is the one sent: everyone's answer to every event, and the note.
function sameAnswers(sent, saved) {
  if (!saved) return false;
  const people = Object.entries(sent.people || {});
  return people.every(([id, person]) => Object.entries(person.events || {}).every(([event, answer]) => saved.people?.[id]?.events?.[event] === answer))
    && String(sent.message || "").trim() === String(saved.message || "").trim();
}

function notice(words) {
  document.documentElement.lang = language;
  root.replaceChildren(el("div", { class: "wwr-notice" }, el("p", { role: "status" }, words)));
}

// The page in the guest's colours: the card's envelope colour behind everything.
function paint() {
  const look = cardLook(view.invitation.card);
  const style = document.body.style;
  for (const [name, value] of Object.entries({ "--wwc-paper": look.paper, "--wwc-ink": look.ink, "--wwc-accent": look.accent, "--wwc-accent-text": look.accentText,
    "--wwc-envelope": look.envelope, "--wwc-envelope-ink": look.envelopeInk, "--wwc-heading": look.headingFont, "--wwc-body": look.bodyFont })) style.setProperty(name, value);
}

// ── The reply as it is being written ────────────────────────────────────────────────────────────────────────────
function startDraft() {
  const reply = view.guest.reply || {};
  draft = { people: {}, answers: { ...(reply.answers || {}) }, message: reply.message || "", sitNear: reply.sitNear || "", address: { ...(reply.address || view.guest.address || {}) } };
  for (const person of view.guest.people) {
    const given = reply.people?.[person.id] || {};
    draft.people[person.id] = { name: given.name || "", events: { ...(given.events || {}) }, answers: { ...(given.answers || {}) } };
  }
}
const personName = (person) => person.name || draft?.people[person.id]?.name || t().yourGuest;
const comingTo = (personId, eventId) => draft.people[personId]?.events?.[eventId] === "yes";
const comingAny = (personId) => view.invitation.events.some((event) => comingTo(personId, event.id));
const askedOf = (question, person) => (question.event ? comingTo(person.id, question.event) : comingAny(person.id));
const anyoneAsked = (question) => view.guest.people.some((person) => askedOf(question, person));

// The same checks the platform makes, in the guest's language, before anything is sent.
function problem() {
  const words = t(), settings = view.invitation.settings;
  for (const person of view.guest.people) {
    for (const event of view.invitation.events) {
      if (!["yes", "no"].includes(draft.people[person.id].events[event.id])) return { message: words.pick(personName(person), event.name), focus: `${person.id}-${event.id}-yes` };
    }
    if (person.plusOne && comingAny(person.id) && settings.plusOneNames && !draft.people[person.id].name.trim()) return { message: words.needName, focus: `${person.id}-name` };
  }
  for (const question of view.invitation.questions) {
    if (!question.required) continue;
    if (question.per === "household") {
      const value = draft.answers[question.id];
      if (anyoneAsked(question) && (value === undefined || value === "")) return { message: words.required(question.label), focus: `h-${question.id}` };
      continue;
    }
    for (const person of view.guest.people) {
      const value = draft.people[person.id].answers[question.id];
      if (askedOf(question, person) && (value === undefined || value === "")) return { message: words.required(`${question.label} (${personName(person)})`), focus: `${person.id}-${question.id}` };
    }
  }
  return null;
}

function replyToSend() {
  const people = {};
  for (const person of view.guest.people) {
    const own = draft.people[person.id];
    const answers = {};
    for (const question of view.invitation.questions) {
      if (question.per !== "household" && askedOf(question, person) && own.answers[question.id] !== undefined && own.answers[question.id] !== "") answers[question.id] = own.answers[question.id];
    }
    people[person.id] = { events: own.events, ...(person.plusOne ? { name: own.name.trim() } : {}), answers };
  }
  const answers = {};
  for (const question of view.invitation.questions) {
    if (question.per === "household" && anyoneAsked(question) && draft.answers[question.id] !== undefined && draft.answers[question.id] !== "") answers[question.id] = draft.answers[question.id];
  }
  return { people, answers, message: draft.message, ...(view.seating?.asks && draft.sitNear.trim() ? { sitNear: draft.sitNear.trim() } : {}), ...(view.invitation.settings.askAddress ? { address: draft.address } : {}) };
}

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────
function questionField(question, id, value, onValue) {
  const words = t();
  const label = el("label", { for: id }, question.label, question.required ? el("span", { class: "wwr-required", "aria-hidden": "true" }, " *") : el("span", { class: "wwr-muted" }, ` (${words.optional})`));
  let input;
  if (question.type === "choice") {
    input = el("select", { id, "aria-required": question.required ? "true" : null }, el("option", { value: "" }, words.choose),
      question.options.map((option) => el("option", { value: option, selected: value === option }, option)));
    input.addEventListener("change", () => onValue(input.value));
  } else if (question.type === "checkbox") {
    // Select all: not a list, one yes-or-no question.
    input = el("input", { id, type: "checkbox", checked: value === true });
    input.addEventListener("change", () => onValue(input.checked));
    return el("div", { class: "wwr-field wwr-check" }, input, el("label", { for: id }, question.label));
  } else if (question.type === "textarea") {
    input = el("textarea", { id, rows: "3", maxlength: "2000", "aria-required": question.required ? "true" : null });
    input.value = value ?? "";
    input.addEventListener("input", () => onValue(input.value));
  } else {
    input = el("input", { id, type: question.type === "number" ? "number" : "text", ...(question.type === "number" ? { min: "0", max: "999", inputmode: "numeric" } : { maxlength: "300" }),
      "aria-required": question.required ? "true" : null });
    input.value = value ?? "";
    input.addEventListener("input", () => onValue(question.type === "number" ? (input.value === "" ? "" : Number(input.value)) : input.value));
  }
  return el("div", { class: "wwr-field" }, label, input);
}

function personBlock(person, refresh) {
  const words = t(), own = draft.people[person.id];
  const block = el("fieldset", { class: "wwr-person" }, el("legend", {}, personName(person)));
  // Their place, once the hosts share the seating: shown before a reply as well as after (docs/scheduler/assigned-seating.md).
  const place = view.seating?.places?.[person.id];
  if (place) block.append(el("p", { class: "wwr-answer wwr-place" }, words.place(place)));
  if (person.plusOne) {
    const id = `${person.id}-name`;
    const input = el("input", { id, type: "text", maxlength: "120", autocomplete: "off" });
    input.value = own.name;
    input.addEventListener("input", () => { own.name = input.value; block.querySelector("legend").textContent = personName(person); });
    block.append(el("div", { class: ["wwr-field", comingAny(person.id) ? "" : "wwr-hidden"].join(" "), "data-when-coming": "" }, el("label", { for: id }, words.guestName), input));
  }
  for (const event of view.invitation.events) {
    const name = `${person.id}-${event.id}`;
    const choice = (answer, text) => {
      const input = el("input", { type: "radio", name, id: `${name}-${answer}`, value: answer, checked: own.events[event.id] === answer });
      input.addEventListener("change", () => { own.events[event.id] = answer; refresh(); });
      return el("label", { class: "wwr-choice", for: `${name}-${answer}` }, input, el("span", {}, text));
    };
    block.append(el("div", { class: "wwr-event-row", role: "radiogroup", "aria-label": `${personName(person)} – ${event.name}` },
      el("span", { class: "wwr-event-label" }, event.name), el("span", { class: "wwr-choices" }, choice("yes", words.accept), choice("no", words.decline))));
  }
  const asked = view.invitation.questions.filter((question) => question.per !== "household" && askedOf(question, person));
  for (const question of asked) {
    block.append(questionField(question, `${person.id}-${question.id}`, own.answers[question.id], (value) => { own.answers[question.id] = value; }));
  }
  return block;
}

function form() {
  const words = t(), settings = view.invitation.settings;
  const box = el("form", { class: "wwr-panel wwr-form", novalidate: true });
  const people = el("div", { class: "wwr-people" });
  const household = el("div", {});
  const refresh = () => {
    // Who is coming decides which questions show; what was typed is kept in the draft, and the answer just chosen
    // keeps the keyboard's place.
    const focused = document.activeElement?.id;
    people.replaceChildren(...view.guest.people.map((person) => personBlock(person, refresh)));
    const asked = view.invitation.questions.filter((question) => question.per === "household" && anyoneAsked(question));
    household.replaceChildren(...(asked.length ? [el("fieldset", { class: "wwr-person" }, el("legend", {}, words.questions),
      asked.map((question) => questionField(question, `h-${question.id}`, draft.answers[question.id], (value) => { draft.answers[question.id] = value; })))] : []));
    if (focused) document.getElementById(focused)?.focus();
  };
  refresh();
  box.append(el("h2", { id: "wwr-reply", tabindex: "-1" }, words.whoComing), people, household);
  if (settings.askMessage) {
    const message = el("textarea", { id: "wwr-message", rows: "3", maxlength: "2000" });
    message.value = draft.message;
    message.addEventListener("input", () => { draft.message = message.value; });
    box.append(el("div", { class: "wwr-field" }, el("label", { for: "wwr-message" }, words.message, el("span", { class: "wwr-muted" }, ` (${words.optional})`)), message));
  }
  // When the hosts arrange seating and take requests: one line for the household.
  if (view.seating?.asks) {
    const near = el("input", { id: "wwr-sit-near", type: "text", maxlength: "120", autocomplete: "off" });
    near.value = draft.sitNear;
    near.addEventListener("input", () => { draft.sitNear = near.value; });
    box.append(el("div", { class: "wwr-field" }, el("label", { for: "wwr-sit-near" }, words.sitNear, el("span", { class: "wwr-muted" }, ` (${words.optional})`)), near));
  }
  if (settings.askAddress) {
    const field = (key, autocomplete) => {
      const input = el("input", { id: `wwr-${key}`, type: "text", autocomplete, maxlength: key.startsWith("line") ? "160" : "80" });
      input.value = draft.address[key] || "";
      input.addEventListener("input", () => { draft.address[key] = input.value; });
      return el("div", { class: `wwr-field wwr-address-${key}` }, el("label", { for: `wwr-${key}` }, words[key]), input);
    };
    box.append(el("fieldset", { class: "wwr-person wwr-address" }, el("legend", {}, words.address, el("span", { class: "wwr-muted" }, ` (${words.optional})`)),
      field("line1", "address-line1"), field("line2", "address-line2"), field("city", "address-level2"), field("region", "address-level1"),
      field("postalCode", "postal-code"), field("country", "country-name")));
  }
  const error = el("p", { class: "wwr-error", role: "alert" });
  const button = el("button", { type: "submit", class: "wwr-button" }, view.guest.repliedAt ? words.update : words.send);
  box.append(error, button);
  box.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (looking) return;
    const wrong = problem();
    if (wrong) { error.textContent = wrong.message; document.getElementById(wrong.focus)?.focus(); return; }
    error.textContent = "";
    button.disabled = true; button.textContent = words.sending;
    const reply = replyToSend();
    try {
      const saved = await saveReply(reply);
      view.guest.reply = saved.reply; view.guest.repliedAt = saved.repliedAt; view.guest.version = saved.version || "";
      editing = false;
      after(true);
    } catch (failure) {
      // Told "changed" with these very answers: an earlier try arrived after all (ours, or the browser's own resend of
      // a request whose connection dropped), and the reply is saved.
      if (failure.status === 409 && failure.body?.state === "changed" && failure.body.view && sameAnswers(reply, failure.body.view.guest?.reply)) {
        view = { ...failure.body.view, seating: failure.body.view.seating || view.seating }; editing = false; startDraft(); after(true);
        return;
      }
      if (failure.status === 409 && failure.body?.state === "changed" && failure.body.view) {
        view = failure.body.view; editing = false; startDraft(); after(false, words.changed);
        return;
      }
      error.textContent = failure.status === 429 ? words.busy : failure.status === 409 ? (failure.body?.state === "closed" ? words.closed : words.notOpen) : words.failed;
      button.disabled = false; button.textContent = view.guest.repliedAt ? words.update : words.send;
    }
  });
  return box;
}

function summary(justSaved) {
  const words = t(), reply = view.guest.reply;
  const box = el("section", { class: "wwr-panel wwr-summary", "aria-live": "polite" }, el("h2", { tabindex: "-1" }, justSaved ? words.thanks : words.yourReply));
  // Their answers to the hosts' questions, in the order asked: "Which meal would you like?: Fish".
  const answered = (answers) => view.invitation.questions.filter((question) => answers?.[question.id] !== undefined && answers[question.id] !== "")
    .map((question) => el("span", { class: "wwr-answer" }, answerLine(question.label, typeof answers[question.id] === "boolean" ? (answers[question.id] ? words.yes : words.no) : answers[question.id])));
  if (!reply) box.append(el("p", {}, words.nothingYet));
  else box.append(el("ul", { class: "wwr-answers" }, view.guest.people.map((person) => {
    const own = reply.people?.[person.id];
    const name = person.name || own?.name || words.yourGuest;
    return el("li", {}, el("strong", {}, name), el("span", {}, view.invitation.events.map((event) =>
      `${event.name}: ${own?.events?.[event.id] === "yes" ? words.accept : own?.events?.[event.id] === "no" ? words.decline : "—"}`).join(" · ")), ...answered(own?.answers),
      view.seating?.places?.[person.id] ? el("span", { class: "wwr-answer wwr-place" }, words.place(view.seating.places[person.id])) : null);
  }), reply.answers && answered(reply.answers).length ? el("li", {}, ...answered(reply.answers)) : null));
  if (reply?.sitNear) box.append(el("p", {}, answerLine(words.sitNear, reply.sitNear)));
  if (reply?.message) box.append(el("blockquote", { class: "wwr-quote" }, ...paragraphs(reply.message)));
  if (view.state === "open") box.append(el("button", { type: "button", class: "wwr-button wwr-quiet", onclick: () => { editing = true; startDraft(); after(); } }, words.change));
  else box.append(el("p", { class: "wwr-muted" }, words.closed));
  return box;
}

// A ready-made invitation (plain) already says above what, when and where: only what it leaves out is said here.
function details() {
  const words = t(), plain = view.invitation.plain === true, all = view.invitation.events;
  const events = plain ? all.filter((event) => event.address || event.mapUrl || event.note) : all;
  if (plain && !events.length && !(view.invitation.settings.replyBy && view.state === "open")) return null;
  const box = el("section", { class: "wwr-panel wwr-details" }, events.length ? el("h2", {}, words.details) : null);
  for (const event of events) {
    const when = plain ? "" : eventWhen(event, language);
    box.append(el("div", { class: "wwr-detail" }, plain && all.length === 1 ? null : el("h3", {}, event.name), when ? el("p", {}, when) : null,
      event.place && !plain ? el("p", {}, event.place) : null, event.address ? el("p", { class: "wwr-muted" }, event.address) : null,
      event.mapUrl ? el("p", {}, el("a", { href: event.mapUrl, target: "_blank", rel: "noopener noreferrer" }, words.map)) : null,
      ...paragraphs(event.note)));
  }
  const replyBy = dayWords(view.invitation.settings.replyBy, language);
  if (replyBy && view.state === "open") box.append(el("p", { class: "wwr-reply-by" }, words.replyBy(replyBy)));
  return box;
}

// What else the event says. The platform wrote this markup itself, from words and addresses alone, and the page's policy runs
// no script in it. Where it is long, a button at the foot of the window goes to the form, so nobody scrolls to find it.
function about(replying) {
  const words = t(), html = view.invitation.details;
  if (!html) return null;
  const box = el("section", { class: "wwr-panel wwr-about", "aria-labelledby": "wwr-about" }, el("h2", { id: "wwr-about" }, words.about));
  const body = el("div", { class: "wwr-about-body" });
  body.innerHTML = html;
  box.append(body);
  if (replying && html.length > 900) {
    box.append(el("p", { class: "wwr-jump" }, el("button", { type: "button", class: "wwr-button", onclick: () => {
      const form = document.getElementById("wwr-reply");
      form?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      form?.focus({ preventScroll: true });
    } }, words.goReply)));
  }
  return box;
}

// What follows the card once it is open: the details, then the form (or the reply they gave, or that replies closed).
// note: why the reply shown isn't the one this guest just wrote (someone else in the household changed it).
function after(justSaved = false, note = "") {
  const host = root.querySelector(".wwr-after");
  // Before they reply, what the event is comes first; after it, their reply does.
  const replying = view.state === "open" && (editing || !view.guest.repliedAt);
  host.replaceChildren(...[details(), note ? el("p", { class: "wwr-panel wwr-changed", role: "alert" }, note) : null,
    ...(replying && !editing ? [about(true), form()] : [replying ? form() : summary(justSaved), about(false)]),
    view.invitation.plain ? null : el("p", { class: "wwr-again" }, el("button", { type: "button", class: "wwr-link", onclick: () => card?.play() }, t().again))].filter(Boolean));
  host.hidden = false;
  if (justSaved) host.querySelector(".wwr-summary h2")?.focus();
  if (note) host.querySelector(".wwr-changed")?.scrollIntoView({ block: "center" });
}

// Whose invitation this is, and a way out for someone who was sent another household's link: the code is forgotten
// here and they type the one from their own invitation.
function whose() {
  const words = t();
  return el("p", { class: "wwr-who" }, words.forYou(view.guest.label), " ", looking ? null : el("button", { type: "button", class: "wwr-link", onclick: notMine }, words.notYou));
}
function forget() {
  card?.stop(); card = null;
  view = null; code = ""; draft = null; editing = false; opened = false;
  try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
function notMine() {
  forget();
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  askCode();
}
// Another household's link opened in the same tab changes only what follows #, which reloads nothing: open theirs.
addEventListener("hashchange", () => {
  const given = tidyCode(new URLSearchParams(location.hash.slice(1)).get("c") || "");
  if (!given || given === tidyCode(code)) return;
  forget();
  start();
});

function languages() {
  const list = view.languages || [];
  if (list.length < 2) return null;
  return el("nav", { class: "wwr-languages", "aria-label": "Language" }, list.map((code) => el("button", {
    type: "button", class: "wwr-language", lang: code, "aria-pressed": code === language ? "true" : "false",
    onclick: () => { if (code !== language) { language = code; draw(); } }
  }, LANGUAGE_NAMES[code] || code)));
}

function draw() {
  const words = t();
  document.documentElement.lang = language;
  // The card's heading, then the website's name unless it says the same ("Buse & Steve | Buse & Steve").
  const heading = cardWords(view.invitation.card, language).heading || words.title, site = view.site?.name || siteName;
  document.title = site && site.trim().toLowerCase() !== heading.trim().toLowerCase() ? `${heading} | ${site}` : heading;
  const cardHost = el("section", { class: "wwr-card", "aria-label": words.title });
  const openRow = el("p", { class: "wwr-open-row" });
  const afterHost = el("div", { class: "wwr-after", hidden: true });
  root.replaceChildren(...[languages(), cardHost, openRow, whose(), afterHost].filter(Boolean));
  card?.stop();
  const events = view.invitation.events.map((event) => ({ name: event.name, when: eventWhen(event, language), place: event.place }));
  const showAfter = () => { opened = true; openRow.replaceChildren(); after(); };
  card = drawCard(cardHost, view.invitation.card, { guestName: view.guest.label, language, events, page: true, still: opened, onOpened: showAfter });
  if (opened) return;
  if (card.opensOnPress) openRow.append(el("button", { type: "button", class: "wwr-button", onclick: (event) => { event.currentTarget.remove(); card.open(); } }, words.open));
  else card.open();
}

async function start() {
  if (!root) return;
  code = code || readCode();
  if (!code) return askCode();
  root.replaceChildren(el("p", { class: "wwr-loading", role: "status" }, t().opening));
  try {
    view = await call("load");
  } catch (failure) {
    if (failure.status === 404) { code = ""; try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ } return askCode(t().badLink); }
    return notice(failure.status === 429 ? t().busy : t().unavailable);
  }
  if (WORDS[view.language]) language = view.language;
  if (view.state === "draft") return notice(t().notOpen);
  startDraft();
  paint();
  draw();
}

if (looking) addEventListener("ww-rsvp-look", (event) => {
  view = event.detail;
  if (WORDS[view.language]) language = view.language;
  opened = false; editing = false;
  startDraft(); paint(); draw();
});
else start();
