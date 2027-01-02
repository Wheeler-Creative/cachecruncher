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
// An invitation's shared link (view.open) knows nobody: the guest gives their name, phone and email with the reply, and
// the platform hands back a code that is theirs alone, kept on this device so they can change their answer. Where that
// link is for the guest list only (view.listOnly), the guest is first found on the list by their phone number, email or
// full name and shown their own invitation; someone not found asks to be added and waits for the hosts (view.pending).
import { cardLook, cardWords, dayWords, drawCard, eventWhen } from "/ww-rsvp-card.js";

const WORDS = {
  en: {
    checkDomain: (name) => `Please check @${name}. It may not receive email.`, useDomain: (name) => `Use @${name}`, keepDomain: "Keep my address",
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
    placeLater: "The location is shared with confirmed guests", closed: "Replies are closed. If something has changed, please get in touch with the hosts.", nothingYet: "You haven't replied yet.", yes: "Yes", no: "No",
    forYou: (label) => `This invitation is for ${label}.`, notYou: "Not you?",
    changed: "Someone in your household changed this reply a moment ago. Here it is now; change it again if you need to.",
    you: "You", yourName: "Your name", theirName: "Their name", addPerson: "Add someone coming with you", remove: "Remove", phone: "Phone number", email: "Email address",
    needFullName: "Please write a name for everyone.", needEmail: "Please give an email address, like name@example.com.", needPhone: "Please give a phone number.", needAddress: "Please give your mailing address: street, city, and state or postal code.",
    someoneElse: "Reply for someone else", repliedAs: (label) => `You replied as ${label}.`,
    already: "A reply from this email address is already saved. To change it, use the phone or computer you replied from, or get in touch with the hosts.",
    findTitle: "Find your invitation", findLabel: "Phone number, email address or full name", findButton: "Find my invitation", finding: "Looking…",
    findSeveral: "More than one invitation matches. Please use your own phone number or email address.",
    replied: "A reply is already saved for this invitation. To change it, use the link or the phone you replied from, or get in touch with the hosts.",
    askTitle: "Ask to be added", askNote: "We couldn't find that on the guest list. Try your phone number or email address, or send the hosts your details.",
    askButton: "Send request", searchAgain: "Search again", asked: "Your request is sent", pending: "The hosts still need to confirm you."
  },
  tr: {
    checkDomain: (name) => `Lütfen @${name} alan adını kontrol edin. E-posta alamayabilir.`, useDomain: (name) => `@${name} kullan`, keepDomain: "Adresimi olduğu gibi bırak",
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
    placeLater: "Konum, onaylanan davetlilerle paylaşılır", closed: "Yanıtlar kapandı. Bir değişiklik varsa lütfen ev sahipleriyle iletişime geçin.", nothingYet: "Henüz yanıt vermediniz.", yes: "Evet", no: "Hayır",
    forYou: (label) => `Bu davetiye ${label} için.`, notYou: "Siz değil misiniz?",
    changed: "Hanenizden biri bu yanıtı az önce değiştirdi. Güncel hâli aşağıda; gerekirse yeniden değiştirebilirsiniz.",
    you: "Siz", yourName: "Adınız", theirName: "Adı", addPerson: "Sizinle gelecek birini ekleyin", remove: "Kaldır", phone: "Telefon numarası", email: "E-posta adresi",
    needFullName: "Lütfen herkes için bir ad yazın.", needEmail: "Lütfen ad@ornek.com gibi bir e-posta adresi yazın.", needPhone: "Lütfen bir telefon numarası yazın.", needAddress: "Lütfen posta adresinizi yazın: sokak, şehir ve il ya da posta kodu.",
    someoneElse: "Başkası için yanıt ver", repliedAs: (label) => `${label} olarak yanıt verdiniz.`,
    already: "Bu e-posta adresinden bir yanıt zaten kaydedilmiş. Değiştirmek için yanıt verdiğiniz telefonu veya bilgisayarı kullanın ya da ev sahipleriyle iletişime geçin.",
    findTitle: "Davetiyenizi bulun", findLabel: "Telefon numarası, e-posta adresi veya ad soyad", findButton: "Davetiyemi bul", finding: "Aranıyor…",
    findSeveral: "Birden fazla davetiye eşleşiyor. Lütfen kendi telefon numaranızı veya e-posta adresinizi kullanın.",
    replied: "Bu davetiye için bir yanıt zaten kaydedilmiş. Değiştirmek için yanıt verdiğiniz bağlantıyı veya telefonu kullanın ya da ev sahipleriyle iletişime geçin.",
    askTitle: "Listeye eklenmeyi isteyin", askNote: "Bunu davetli listesinde bulamadık. Telefon numaranızı veya e-posta adresinizi deneyin ya da bilgilerinizi ev sahiplerine gönderin.",
    askButton: "İsteği gönder", searchAgain: "Yeniden ara", asked: "İsteğiniz gönderildi", pending: "Ev sahiplerinin sizi onaylaması gerekiyor."
  },
  es: {
    checkDomain: (name) => `Revisa @${name}. Es posible que no reciba correos.`, useDomain: (name) => `Usar @${name}`, keepDomain: "Conservar mi dirección",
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
    placeLater: "La ubicación se comparte con los invitados confirmados", closed: "Las respuestas están cerradas. Si algo ha cambiado, ponte en contacto con los anfitriones.", nothingYet: "Todavía no has respondido.", yes: "Sí", no: "No",
    forYou: (label) => `Esta invitación es para ${label}.`, notYou: "¿No eres tú?",
    changed: "Alguien de tu hogar acaba de cambiar esta respuesta. Aquí está como quedó; cámbiala otra vez si lo necesitas.",
    you: "Tú", yourName: "Tu nombre", theirName: "Su nombre", addPerson: "Añade a quien venga contigo", remove: "Quitar", phone: "Número de teléfono", email: "Correo electrónico",
    needFullName: "Escribe un nombre para cada persona.", needEmail: "Escribe un correo electrónico, como nombre@ejemplo.com.", needPhone: "Escribe un número de teléfono.", needAddress: "Escribe tu dirección postal: calle, ciudad y provincia o código postal.",
    someoneElse: "Responder por otra persona", repliedAs: (label) => `Respondiste como ${label}.`,
    already: "Ya hay una respuesta guardada con este correo. Para cambiarla, usa el teléfono u ordenador desde el que respondiste o ponte en contacto con los anfitriones.",
    findTitle: "Busca tu invitación", findLabel: "Número de teléfono, correo o nombre completo", findButton: "Buscar mi invitación", finding: "Buscando…",
    findSeveral: "Coincide más de una invitación. Usa tu propio número de teléfono o correo.",
    replied: "Ya hay una respuesta guardada para esta invitación. Para cambiarla, usa el enlace o el teléfono con el que respondiste o ponte en contacto con los anfitriones.",
    askTitle: "Pide que te añadan", askNote: "No lo encontramos en la lista de invitados. Prueba con tu teléfono o correo, o envía tus datos a los anfitriones.",
    askButton: "Enviar solicitud", searchAgain: "Buscar otra vez", asked: "Tu solicitud está enviada", pending: "Los anfitriones aún tienen que confirmarte."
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
// The shared link's code, while this device's own reply through it is what shows.
let shared = "";
const ownKey = (link) => `ww-rsvp-own-${tidyCode(link)}`;
const ownCode = (link) => { try { return localStorage.getItem(ownKey(link)) || ""; } catch { return ""; } };
function keepOwn(link, own) { try { if (own) localStorage.setItem(ownKey(link), own); else localStorage.removeItem(ownKey(link)); } catch { /* a private window keeps nothing */ } }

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
    && String(sent.message || "").trim() === String(saved.message || "").trim()
    && lastDigits(sent.contact?.phone) === lastDigits(saved.contact?.phone || sent.contact?.phone);
}
// A number is saved in one format, so it can come back written another way than it was typed.
const lastDigits = (phone) => String(phone || "").replace(/\D/g, "").slice(-7);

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
  draft = { people: {}, answers: { ...(reply.answers || {}) }, message: reply.message || "", sitNear: reply.sitNear || "", address: { ...(reply.address || {}) },
    contact: { phone: "", email: "", ...(reply.contact || {}) } };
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
  if (view.open) for (const person of view.guest.people) if (!draft.people[person.id].name.trim()) return { message: words.needFullName, focus: `${person.id}-name` };
  if (settings.askContact) {
    const asked = contactAsked(), email = draft.contact.email.trim(), phone = draft.contact.phone.trim();
    if ((asked.email === "required" || (asked.email === "optional" && email)) && !/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(email)) return { message: words.needEmail, focus: "wwr-email" };
    if ((asked.phone === "required" || (asked.phone === "optional" && phone)) && (phone.match(/\d/g) || []).length < 7) return { message: words.needPhone, focus: "wwr-phone" };
  }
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
  if (settings.addressRequired) {
    const given = (key) => String(draft.address[key] || "").trim();
    const missing = !given("line1") ? "line1" : !given("city") ? "city" : !given("region") && !given("postalCode") ? "postalCode" : "";
    if (missing) return { message: words.needAddress, focus: `wwr-${missing}` };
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
  return { people, answers, message: draft.message, ...(view.seating?.asks && draft.sitNear.trim() ? { sitNear: draft.sitNear.trim() } : {}), ...(view.invitation.settings.askAddress ? { address: draft.address } : {}),
    ...(view.invitation.settings.askContact ? { contact: { email: draft.contact.email.trim(), phone: draft.contact.phone.trim() } } : {}),
    ...(view.open ? { household: view.guest.people.map((person) => ({ id: person.id, name: draft.people[person.id].name.trim() })), language } : {}) };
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
  const words = t(), own = draft.people[person.id], first = view.guest.people[0] === person;
  // On the shared link the block is headed by the name as it is typed.
  const heading = () => own.name.trim() || (first ? words.you : words.yourGuest);
  const block = el("fieldset", { class: "wwr-person" }, el("legend", {}, view.open ? heading() : personName(person)));
  if (view.open) {
    const id = `${person.id}-name`;
    const input = el("input", { id, type: "text", maxlength: "120", autocomplete: first ? "name" : "off", "aria-required": "true" });
    input.value = own.name;
    input.addEventListener("input", () => { own.name = input.value; block.querySelector("legend").textContent = heading(); });
    block.append(el("div", { class: "wwr-field" }, el("label", { for: id }, first ? words.yourName : words.theirName, el("span", { class: "wwr-required", "aria-hidden": "true" }, " *")), input));
  }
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
  if (view.open && !first) {
    block.append(el("button", { type: "button", class: "wwr-link", onclick: () => {
      view.guest.people = view.guest.people.filter((other) => other !== person);
      delete draft.people[person.id];
      refresh();
    } }, words.remove));
  }
  return block;
}

// Someone coming with whoever opened the shared link starts with their answers.
function addPerson(refresh) {
  let number = 2;
  while (draft.people[`p${number}`]) number += 1;
  const id = `p${number}`;
  view.guest.people = [...view.guest.people, { id, name: "", plusOne: false }];
  draft.people[id] = { name: "", events: { ...draft.people[view.guest.people[0].id].events }, answers: {} };
  refresh();
  document.getElementById(`${id}-name`)?.focus();
}

// Which of a phone number and an email address this reply asks, and whether each must be given: "off", "optional" or
// "required".
const contactAsked = () => view.invitation.settings.contact || { phone: "required", email: "required" };
// A star on what must be given, "(optional)" on what needn't.
const mark = (required) => (required ? el("span", { class: "wwr-required", "aria-hidden": "true" }, " *") : el("span", { class: "wwr-muted" }, ` (${t().optional})`));

// The phone number and email address asked with the reply.
function contactFields() {
  const words = t(), asked = contactAsked();
  const field = (key, type, autocomplete, label) => {
    if (asked[key] === "off") return null;
    const required = asked[key] === "required";
    const input = el("input", { id: `wwr-${key}`, type, autocomplete, maxlength: key === "email" ? "320" : "60", ...(required ? { "aria-required": "true" } : {}) });
    input.value = draft.contact[key] || "";
    input.addEventListener("input", () => { draft.contact[key] = input.value; });
    return el("div", { class: "wwr-field" }, el("label", { for: `wwr-${key}` }, label, mark(required)), input);
  };
  return el("div", { class: "wwr-contact" }, ...[field("phone", "tel", "tel", words.phone), field("email", "email", "email", words.email)].filter(Boolean));
}

function form() {
  const words = t(), settings = view.invitation.settings;
  const box = el("form", { class: "wwr-panel wwr-form", novalidate: true });
  const people = el("div", { class: "wwr-people" });
  const household = el("div", {});
  const more = el("p", { class: "wwr-add" });
  const refresh = () => {
    // Who is coming decides which questions show; what was typed is kept in the draft, and the answer just chosen
    // keeps the keyboard's place.
    const focused = document.activeElement?.id;
    people.replaceChildren(...view.guest.people.map((person) => personBlock(person, refresh)));
    // Up to a household's twelve, once somebody is coming.
    more.replaceChildren(...(view.open && view.guest.people.length < 12 && view.guest.people.some((person) => comingAny(person.id))
      ? [el("button", { type: "button", class: "wwr-button wwr-quiet", onclick: () => addPerson(refresh) }, words.addPerson)] : []));
    const asked = view.invitation.questions.filter((question) => question.per === "household" && anyoneAsked(question));
    household.replaceChildren(...(asked.length ? [el("fieldset", { class: "wwr-person" }, el("legend", {}, words.questions),
      asked.map((question) => questionField(question, `h-${question.id}`, draft.answers[question.id], (value) => { draft.answers[question.id] = value; })))] : []));
    if (focused) document.getElementById(focused)?.focus();
  };
  refresh();
  const asking = view.open && view.listOnly;
  if (asking) box.append(el("h2", { id: "wwr-reply", tabindex: "-1" }, words.askTitle), el("p", {}, words.askNote),
    el("p", {}, el("button", { type: "button", class: "wwr-link", onclick: () => { view.asking = false; after(); } }, words.searchAgain)));
  box.append(el("h2", asking ? {} : { id: "wwr-reply", tabindex: "-1" }, words.whoComing), people, more, ...(settings.askContact ? [contactFields()] : []), household);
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
      const input = el("input", { id: `wwr-${key}`, type: "text", autocomplete, maxlength: key.startsWith("line") ? "160" : "80",
        ...(settings.addressRequired && ["line1", "city"].includes(key) ? { "aria-required": "true" } : {}) });
      input.value = draft.address[key] || "";
      input.addEventListener("input", () => { draft.address[key] = input.value; });
      return el("div", { class: `wwr-field wwr-address-${key}` }, el("label", { for: `wwr-${key}` }, words[key]), input);
    };
    box.append(el("fieldset", { class: "wwr-person wwr-address" }, el("legend", {}, words.address, mark(settings.addressRequired)),
      field("line1", "address-line1"), field("line2", "address-line2"), field("city", "address-level2"), field("region", "address-level1"),
      field("postalCode", "postal-code"), field("country", "country-name")));
  }
  const error = el("p", { class: "wwr-error", role: "alert" });
  let acceptedEmail = "";
  const sendWords = () => (view.guest.repliedAt ? words.update : asking ? words.askButton : words.send);
  const button = el("button", { type: "submit", class: "wwr-button" }, sendWords());
  box.append(error, button);
  box.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (looking) return;
    const wrong = problem();
    if (wrong) { error.textContent = wrong.message; document.getElementById(wrong.focus)?.focus(); return; }
    error.textContent = "";
    button.disabled = true; button.textContent = words.sending;
    const reply = replyToSend();
    if (reply.contact?.email && reply.contact.email !== acceptedEmail) reply.checkEmail = true;
    try {
      const saved = await saveReply(reply);
      // Through the shared link: from here on this is their own reply, under their own code.
      if (view.open && saved.code) { shared = code; code = saved.code; keepOwn(shared, saved.code); view = saved.view; startDraft(); draw(); }
      else { view.guest.reply = saved.reply; view.guest.repliedAt = saved.repliedAt; view.guest.version = saved.version || ""; }
      editing = false;
      after(true);
    } catch (failure) {
      if (failure.status === 422 && failure.body?.state === "checkEmail") {
        button.disabled = false; button.textContent = sendWords();
        const input = box.querySelector("#wwr-email"), { domain, suggestion } = failure.body;
        if (!input || input.value.trim() !== reply.contact.email) return;
        const choose = (name) => {
          if (input.value.trim() !== reply.contact.email) return;
          input.value = reply.contact.email.replace(/@[^@]+$/, () => "@" + name);
          input.dispatchEvent(new Event("input"));
          acceptedEmail = input.value;
          box.requestSubmit();
        };
        error.textContent = words.checkDomain(domain) + " ";
        if (suggestion) error.append(el("button", { type: "button", class: "wwr-link", onclick: () => choose(suggestion) }, words.useDomain(suggestion)));
        error.append(el("button", { type: "button", class: "wwr-link", onclick: () => choose(domain) }, words.keepDomain));
        input.addEventListener("input", () => { error.textContent = ""; }, { once: true });
        input.focus();
        return;
      }
      if (failure.status === 409 && failure.body?.state === "already") { error.textContent = words.already; button.disabled = false; button.textContent = sendWords(); return; }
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
      button.disabled = false; button.textContent = sendWords();
    }
  });
  return box;
}

// What they looked themselves up with goes where the form asks for it, so it is typed once. Only what they typed: the
// list's own phone and email are never shown to somebody who found a household by name.
function fillContact(typed) {
  if (typed.includes("@")) draft.contact.email ||= typed;
  else if (!/\p{L}/u.test(typed)) draft.contact.phone ||= typed;
}

// Where the shared link is for the guest list only: who is this? Their own invitation, or the form that asks to be added.
function finder() {
  const words = t();
  const input = el("input", { id: "wwr-find", type: "text", maxlength: "200", autocomplete: "on" });
  const error = el("p", { class: "wwr-error", role: "alert" });
  const button = el("button", { type: "submit", class: "wwr-button" }, words.findButton);
  const box = el("form", { class: "wwr-panel wwr-form", novalidate: true }, el("h2", { id: "wwr-reply", tabindex: "-1" }, words.findTitle),
    el("div", { class: "wwr-field" }, el("label", { for: "wwr-find" }, words.findLabel), input), error, button);
  box.addEventListener("submit", async (event) => {
    event.preventDefault();
    const typed = input.value.trim();
    if (looking || !typed) return input.focus();
    error.textContent = ""; button.disabled = true; button.textContent = words.finding;
    try {
      const found = await call("save", { reply: { find: typed }, version: "" });
      // Their own invitation from here on, under their own code, as after a reply through the link.
      if (found.found) { shared = code; code = found.code; keepOwn(shared, code); view = found.view; startDraft(); fillContact(typed); draw(); after(); root.querySelector("#wwr-reply")?.focus(); return; }
      if (found.several) error.textContent = words.findSeveral;
      else {
        // Not on the list: ask, with what they typed already filled in.
        view.asking = true;
        fillContact(typed);
        if (!typed.includes("@") && /\p{L}/u.test(typed)) draft.people[view.guest.people[0].id].name ||= typed;
        after(); root.querySelector("#wwr-reply")?.focus();
        return;
      }
    } catch (failure) {
      error.textContent = failure.body?.state === "replied" ? words.replied : failure.status === 429 ? words.busy : failure.status === 409 ? words.closed : words.failed;
    }
    button.disabled = false; button.textContent = words.findButton;
  });
  return box;
}

function summary(justSaved) {
  const words = t(), reply = view.guest.reply;
  const box = el("section", { class: "wwr-panel wwr-summary", "aria-live": "polite" }, el("h2", { tabindex: "-1" }, justSaved ? (view.pending ? words.asked : words.thanks) : words.yourReply),
    view.pending ? el("p", {}, words.pending) : null);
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

// A location kept to the guests on the list says so in the page's language until this one is among them.
const placeOf = (event) => (view.placeHidden ? t().placeLater : event.place);

// A ready-made invitation (plain) already says above what, when and where: only what it leaves out is said here.
function details() {
  const words = t(), plain = view.invitation.plain === true, all = view.invitation.events;
  const events = plain ? all.filter((event) => event.address || event.mapUrl || event.note) : all;
  if (plain && !events.length && !(view.invitation.settings.replyBy && view.state === "open")) return null;
  const box = el("section", { class: "wwr-panel wwr-details" }, events.length ? el("h2", {}, words.details) : null);
  for (const event of events) {
    const when = plain ? "" : eventWhen(event, language);
    box.append(el("div", { class: "wwr-detail" }, plain && all.length === 1 ? null : el("h3", {}, event.name), when ? el("p", {}, when) : null,
      placeOf(event) && !plain ? el("p", {}, placeOf(event)) : null, event.address ? el("p", { class: "wwr-muted" }, event.address) : null,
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
  const answer = () => (view.open && view.listOnly && !view.asking ? finder() : form());
  host.replaceChildren(...[details(), note ? el("p", { class: "wwr-panel wwr-changed", role: "alert" }, note) : null,
    ...(replying && !editing ? [about(true), answer()] : [replying ? answer() : summary(justSaved), about(false)]),
    view.invitation.plain ? null : el("p", { class: "wwr-again" }, el("button", { type: "button", class: "wwr-link", onclick: replay }, t().again))].filter(Boolean));
  host.hidden = false;
  if (justSaved) host.querySelector(".wwr-summary h2")?.focus();
  if (note) host.querySelector(".wwr-changed")?.scrollIntoView({ block: "center" });
}

// The button is under the reply, the card at the top of the page: go to the card, then play it where it can be seen.
function replay() {
  scrollTo({ top: 0, behavior: "instant" });
  card?.play();
}

// Whose invitation this is, and a way out for someone who was sent another household's link: the code is forgotten
// here and they type the one from their own invitation.
function whose() {
  const words = t();
  if (view.open) return null;
  // Found on the list from this device and yet to answer: whose it is, and a way back to the search.
  if (shared && !view.guest.repliedAt) return el("p", { class: "wwr-who" }, words.forYou(view.guest.label), " ", el("button", { type: "button", class: "wwr-link", onclick: someoneElse }, words.notYou));
  if (shared) return el("p", { class: "wwr-who" }, words.repliedAs(view.guest.label), " ", el("button", { type: "button", class: "wwr-link", onclick: someoneElse }, words.someoneElse));
  return el("p", { class: "wwr-who" }, words.forYou(view.guest.label), " ", looking ? null : el("button", { type: "button", class: "wwr-link", onclick: notMine }, words.notYou));
}
// Another reply through the same shared link from this device: the empty form again.
function someoneElse() {
  const link = shared;
  keepOwn(link, "");
  forget();
  code = link;
  start();
}
function forget() {
  card?.stop(); card = null;
  view = null; code = ""; shared = ""; draft = null; editing = false; opened = false;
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
  if (!given || given === tidyCode(shared || code)) return;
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
  const events = view.invitation.events.map((event) => ({ name: event.name, when: eventWhen(event, language), place: placeOf(event) }));
  const showAfter = () => { opened = true; openRow.replaceChildren(); after(); };
  card = drawCard(cardHost, view.invitation.card, { guestName: view.guest.label, language, events, page: true, still: opened, onOpened: showAfter, website: location.host });
  if (opened) return;
  if (card.opensOnPress) openRow.append(el("button", { type: "button", class: "wwr-button", onclick: (event) => { event.currentTarget.remove(); card.open(); } }, words.open));
  else card.open();
}

// This device has replied through the shared link before: show that reply, to see or change. One that is gone (taken off
// the list) leaves the empty form.
async function showOwnReply() {
  const link = code, open = view;
  code = ownCode(link);
  try { view = await call("load"); shared = link; }
  catch (failure) {
    code = link; view = open;
    if (failure.status === 404) keepOwn(link, "");
  }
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
  if (view.open && ownCode(code)) await showOwnReply();
  if (view.open && (view.languages || []).includes((navigator.language || "").slice(0, 2).toLowerCase())) language = navigator.language.slice(0, 2).toLowerCase();
  else if (WORDS[view.language]) language = view.language;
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
