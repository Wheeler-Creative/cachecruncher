// A shipping plan as its customer sees it, inside the website's own page (scripts/commerce/shipping-plan-runtime.mjs): what the
// plan costs and how to join, what an emailed link opens, and for someone on the plan their next box, card and past boxes.
(() => {
  const root = document.querySelector("[data-ww-shipping-plan]");
  if (!root) return;
  let token = location.hash.slice(1), busy = false;
  const params = new URLSearchParams(location.search), setup = /^cs_[A-Za-z0-9_]+$/.test(params.get("setup") || "") ? params.get("setup") : "";
  const opened = /^\/shipping-plan\/access\/?$/.test(location.pathname);
  // The link's key stays in the address until it is used, so a page loaded again still opens it; then it goes.
  const cleanAddress = () => history.replaceState(null, "", "/shipping-plan/");
  if (location.search) cleanAddress();

  const node = (tag, props = {}, ...children) => {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) if (key.startsWith("on")) element.addEventListener(key.slice(2), value); else if (value !== false) element.setAttribute(key, value === true ? "" : value);
    element.append(...children.flat().filter((child) => child || child === 0));
    return element;
  };
  const button = (text, action, kind = "ww-ship-button") => node("button", { type: "button", class: kind, onclick: action }, text);
  const note = (text, error = false) => node("p", { role: error ? "alert" : "status", class: "ww-ship-message" }, text);
  const money = (amount, currency) => {
    const format = new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD" });
    return format.format(amount / 10 ** format.resolvedOptions().maximumFractionDigits);
  };
  const date = (value) => value ? new Date(value).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }).replaceAll(" ", "\u00a0") : "";
  const safeLink = (value) => { try { const url = new URL(value); return url.protocol === "https:" ? url.href : ""; } catch { return ""; } };
  const BRANDS = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", american_express: "American Express", discover: "Discover", jcb: "JCB", diners: "Diners Club" };
  const cardName = (card) => `${BRANDS[String(card.brand).toLowerCase()] || card.brand || "Card"} ending ${card.last4}`;
  // A flag for the trip to the card page and back, so the page can say how it went.
  const trip = { start() { try { sessionStorage.setItem("ww-ship-card", "1"); } catch { /* storage may be unavailable */ } },
    over() { try { const was = sessionStorage.getItem("ww-ship-card"); sessionStorage.removeItem("ww-ship-card"); return Boolean(was); } catch { return false; } } };

  // The website's own account script (customer-session.js) stands after this one and has run once the page is read.
  const pageRead = new Promise((done) => { if (document.readyState === "complete") done(); else document.addEventListener("DOMContentLoaded", done, { once: true }); });
  // Someone signed in to their account on this website: the account says who they are, and no emailed link is needed.
  async function accountHeaders() {
    if (!document.querySelector("[data-ww-customer-site]")) return {};
    try {
      if (!window.wwCustomerSession) await pageRead;
      return (await window.wwCustomerSession()).headers || {};
    } catch { return {}; }
  }
  async function api(action, body = null, search = "") {
    const response = await fetch("/api/shipping-plan/" + action + search, { method: body ? "POST" : "GET", credentials: "same-origin",
      headers: { "content-type": "application/json", ...(["status", "accept", "card"].includes(action) ? await accountHeaders() : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || "Your shipping plan could not be opened."), { status: response.status, state: data.state });
    return data;
  }
  // The cart reads this to say a member's order will ship with their plan. A plan known by the account is left out: signing out
  // of the account ends it, and the cart would go on promising it.
  function remember(data) {
    try {
      if (data.signedIn && !data.account && data.member?.status === "active" && data.plan) localStorage.setItem("ww-shipping-plan", JSON.stringify({ name: data.plan.name }));
      else localStorage.removeItem("ww-shipping-plan");
    } catch { /* storage may be unavailable */ }
  }
  // One press at a time. What went wrong is said beside the button that was pressed.
  async function press(control, working, work) {
    if (busy) return;
    const words = control.textContent, place = control.closest("form") || control.parentElement;
    place.querySelector(":scope > .ww-ship-message")?.remove();
    busy = true; control.disabled = true; control.textContent = working;
    try { await work(); }
    catch (failure) { place.append(note(failure.message, true)); }
    finally { busy = false; control.disabled = false; control.textContent = words; }
  }

  // ---- The website's own button

  // Its colour is the website's: the store's own buttons where the website styles them, else a button of its own, else its
  // accent colour, else its text colour. The words on it are then whichever of the button's own, white and near black reads.
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  function rgb(value) {
    if (!pixel || !value || !CSS.supports("color", value)) return null;
    pixel.clearRect(0, 0, 1, 1); pixel.fillStyle = "#0000"; pixel.fillStyle = value; pixel.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
    return a < 250 ? null : [r, g, b];
  }
  const light = (color) => color.map((part) => part / 255).map((part) => part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4).reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  function wearSite() {
    const put = (name, value) => { if (value) root.style.setProperty(name, value); };
    let behind = null;
    for (let element = root; element && !behind; element = element.parentElement) behind = rgb(getComputedStyle(element).backgroundColor);
    behind ||= [255, 255, 255];
    const text = getComputedStyle(root).color, seen = (value) => { const color = rgb(value); return color && contrast(color, behind) >= 1.6 ? color : null; };
    // The browser's own grey is no style of the website's: revert gives that grey to compare with.
    const plain = node("button", { type: "button", hidden: true }), store = node("button", { type: "button", class: "ww-store-checkout", hidden: true });
    plain.style.setProperty("background", "revert", "important");
    root.append(plain, store);
    const grey = getComputedStyle(plain).backgroundColor;
    const candidates = [store, ...document.querySelectorAll(".btn-primary, .button-primary, .btn, .button")].filter((element) => {
      const color = getComputedStyle(element).backgroundColor;
      return color !== grey && seen(color);
    });
    const own = candidates[0] && getComputedStyle(candidates[0]), tokens = getComputedStyle(document.documentElement);
    const fill = own?.backgroundColor || ["--color-accent", "--accent", "--color-primary", "--primary"].map((name) => tokens.getPropertyValue(name).trim()).find(seen) || text;
    const color = rgb(fill) || [25, 28, 33], ink = [own?.color, "#ffffff", "#14171b"].map((value) => [value, rgb(value)]).filter(([, value]) => value);
    put("--ww-ship-fill", fill);
    put("--ww-ship-ink", (ink.find(([, value]) => contrast(value, color) >= 4.5) || ink.sort((a, b) => contrast(b[1], color) - contrast(a[1], color))[0])[0]);
    if (own) for (const [name, value] of [["radius", own.borderRadius], ["font", own.fontFamily], ["weight", own.fontWeight], ["case", own.textTransform], ["spacing", own.letterSpacing]]) put(`--ww-ship-button-${name}`, value);
    plain.remove(); store.remove();
  }

  // ---- What a plan is, said the same way wherever it is shown

  const often = (term) => (term?.label || "").replace(/^[A-Z]/, (letter) => letter.toLowerCase());
  const local = (plan) => plan?.delivery === "local";
  const price = (plan) => local(plan) ? (plan.feeAmount ? `${money(plan.feeAmount, plan.currency)} a delivery` : "Free delivery") : plan.feeAmount ? `${money(plan.feeAmount, plan.currency)} a box` : "Free shipping";
  const freeOver = (plan) => plan.feeAmount && plan.freeOverAmount != null ? `Free when a box holds ${money(plan.freeOverAmount, plan.currency)} or more` : "";
  function priceBlock(plan) {
    return node("div", { class: "ww-ship-price" }, node("strong", {}, price(plan)), freeOver(plan) && node("span", {}, freeOver(plan)));
  }
  function howItWorks(plan, term, shop) {
    if (local(plan)) return node("div", { class: "ww-ship-how" }, node("h2", {}, "How it works"), node("ol", {},
      node("li", {}, "Order as usual. There is no delivery to pay at checkout."),
      node("li", {}, `${shop} brings your orders to you together ${plan.terms.length > 1 ? "as often as you choose" : often(term)}.`),
      node("li", {}, !plan.feeAmount ? "Every delivery is free." : { card: `Your card is charged ${money(plan.feeAmount, plan.currency)} when a delivery leaves the shop. Nothing is charged today.`,
        invoice: "You get an invoice by email when a delivery leaves the shop. Nothing to pay today.", record: `${shop} bills you for delivery. Nothing to pay today.` }[plan.collect])));
    const paid = !plan.feeAmount ? "Every box ships free." : { card: `Your card is charged ${money(plan.feeAmount, plan.currency)} when a box ships. Nothing is charged today.`,
      invoice: "You get an invoice by email when a box ships. Nothing to pay today.", record: `${shop} bills you for shipping. Nothing to pay today.` }[plan.collect];
    return node("div", { class: "ww-ship-how" }, node("h2", {}, "How it works"), node("ol", {},
      node("li", {}, "Order as usual. There is no shipping to pay at checkout."),
      node("li", {}, `${shop} packs your orders together and ships them ${plan.terms.length > 1 ? "as often as you choose" : often(term)}.`),
      node("li", {}, paid)));
  }
  const page = (...parts) => { root.replaceChildren(...parts.flat().filter(Boolean)); };
  const heading = (text) => node("h1", {}, text);
  const lead = (text) => node("p", { class: "ww-ship-lead" }, text);
  const shopName = (data) => data?.siteName || "The shop";
  const pitch = (plans) => plans.every((plan) => plan.feeAmount) ? "Ship your orders together and pay for shipping once a box, not once an order." : "Ship your orders together, with no shipping to pay at checkout.";
  // A choice drawn as cards. The first is chosen, so the page never waits on one the customer did not see.
  function choices(name, legend, options, chosen) {
    const picked = options.some((option) => option.value === chosen) ? chosen : options[0]?.value;
    return node("fieldset", { class: "ww-ship-choices" }, node("legend", {}, legend), options.map((option) => node("label", { class: "ww-ship-choice" },
      node("input", { type: "radio", name, value: option.value, checked: option.value === picked }), node("span", {}, node("strong", {}, option.title), option.text && node("small", {}, option.text)))));
  }
  const chosenIn = (form, name) => form.querySelector(`input[name=${name}]:checked`)?.value || "";

  // ---- Not known yet: which plans there are, and an email to open or join one

  function sentView(data, email, message) {
    page(heading("Check your email"), lead(message), node("p", {}, "The link works for 30 minutes. If it isn't there in a few minutes, look in your junk folder."),
      node("p", { class: "ww-ship-small" }, `Sent for ${email}.`), node("div", { class: "ww-ship-actions" }, button("Use a different email", () => emailView(data), "ww-ship-button ww-ship-quiet")));
    root.querySelector("h1").tabIndex = -1; root.querySelector("h1").focus();
  }
  function emailView(data, message = "") {
    const plans = data?.joinable || [], one = plans.length === 1 ? plans[0] : null, shop = shopName(data);
    const email = node("input", { type: "email", name: "email", autocomplete: "email", required: true, maxlength: "254" });
    const submit = node("button", { type: "submit", class: "ww-ship-button" }, "Email me a link");
    const account = document.querySelector("header [data-ww-account-link]");
    const form = node("form", { class: "ww-ship-form", onsubmit: (event) => {
      event.preventDefault();
      press(submit, "Sending…", async () => {
        const planId = one ? one.id : chosenIn(form, "plan");
        sentView(data, email.value.trim(), (await api("request", { email: email.value, ...(planId ? { planId } : {}) })).message);
      });
    } }, plans.length > 1 && choices("plan", "Choose a plan", plans.map((plan) => ({ value: plan.id, title: plan.name,
      text: [price(plan), freeOver(plan), plan.terms.length > 1 ? "" : `Ships ${often(plan.terms[0])}`].filter(Boolean).join(". ") + "." }))),
    node("label", { class: "ww-ship-field" }, "Email address", email),
    node("p", { class: "ww-ship-small" }, plans.length ? "We'll email you a link to join. Already on a plan? Use the email you joined with and the link opens it." : "We'll email you a link to open your plan."), submit,
    account && node("p", { class: "ww-ship-small" }, "Have an account here? ", node("a", { href: "/_account/", onclick: (event) => { if (!account.getAttribute("aria-haspopup")) return; event.preventDefault(); account.click(); } }, "Sign in"), " and you won't need a link."));
    page(heading(one ? one.name : plans.length ? "Shipping plans" : "Shipping plan"), message && note(message, true),
      lead(plans.length ? pitch(plans) : `Shipping plans here are by invitation. If ${shop} added you to one, open it here.`),
      one ? node("div", { class: "ww-ship-join" }, priceBlock(one), form, howItWorks(one, one.terms[0], shop)) : form);
  }

  // ---- Joining: everything agreed to, on one page

  // Opened from an emailed link, that link is used up only when the customer agrees; from the account, the plan is chosen here.
  function joinView(data, { plans = null } = {}) {
    let plan = plans ? plans[0] : data.plan;
    const { member } = data, shop = shopName(data), needsCard = () => plan.collect === "card" && !member.card;
    const body = node("div", { class: "ww-ship-join" });
    const draw = (cadence) => {
      const term = () => plan.terms.find((entry) => entry.cadence === (chosenIn(form, "cadence") || plan.terms[0].cadence)) || plan.terms[0];
      const words = node("span"), agree = node("input", { type: "checkbox", name: "agree", required: true });
      const submit = node("button", { type: "submit", class: "ww-ship-button" }, needsCard() ? "Agree and add a card" : "Agree and join");
      const say = () => words.replaceChildren(node("strong", {}, local(plan) ? "I agree to these delivery terms." : "I agree to these shipping terms."), node("small", {}, term().text));
      const form = node("form", { class: "ww-ship-form", onchange: say, onsubmit: (event) => {
        event.preventDefault();
        press(submit, needsCard() ? "Opening the card page…" : "Joining…", async () => {
          if (token) { await api("redeem", { token }); token = ""; cleanAddress(); }
          const result = await api("accept", { agree: agree.checked, cadence: term().cadence, ...(plans ? { planId: plan.id } : {}) });
          const next = result.checkoutUrl && safeLink(result.checkoutUrl);
          if (next) { trip.start(); location.assign(next); } else await load("", "You're on the plan.");
        });
      } }, plan.terms.length > 1 && choices("cadence", local(plan) ? "How often should your orders come?" : "How often should your orders ship?", plan.terms.map((entry) => ({ value: entry.cadence, title: entry.label })), cadence),
      node("label", { class: "ww-ship-agree" }, agree, words),
      needsCard() && node("p", { class: "ww-ship-small" }, local(plan) ? "Next, you add your card on a secure page. Nothing is charged until a delivery leaves the shop." : "Next, you add your card on a secure page. Nothing is charged until a box ships."), submit);
      say();
      body.replaceChildren(priceBlock(plan), form, howItWorks(plan, term(), shop));
    };
    const pick = plans?.length > 1 && node("div", { onchange: (event) => { plan = plans.find((entry) => entry.id === event.target.value) || plan; draw(); } },
      choices("plan", "Choose a plan", plans.map((entry) => ({ value: entry.id, title: entry.name, text: price(entry) }))));
    draw(member.cadence);
    page(heading(plans?.length > 1 ? "Shipping plans" : plan.name), lead(plans ? pitch(plans) : local(plan) ? `${shop} can bring your orders to you together.` : plan.feeAmount ? `${shop} can ship your orders together, so you pay for shipping once a box.` : `${shop} can ship your orders together, with free shipping.`),
      pick, body, node("p", { class: "ww-ship-small" }, `${token ? "This link is for" : "Signed in as"} ${member.email}.`), !token && !data.account && signOut());
  }

  // An emailed link for someone already on a plan: what it opens, and the press that opens it.
  function openView(data) {
    const open = button("Open my shipping plan", () => press(open, "Opening…", async () => {
      try { await api("redeem", { token }); }
      catch (failure) { if (failure.status !== 401) throw failure; token = ""; return ended(failure); }
      token = ""; cleanAddress(); await load();
    }));
    page(heading(data?.plan?.name || "Your shipping plan"), lead(data?.plan ? `Your shipping plan at ${data.siteName || "this shop"}: your next box, what is waiting for it, and your card.` : "This link opens your shipping plan."),
      node("div", { class: "ww-ship-actions" }, open), data?.member?.email && node("p", { class: "ww-ship-small" }, `This link is for ${data.member.email}. It works once.`));
  }

  // A link that no longer works. Someone this browser already knows sees their plan; anyone else is told, and can ask again.
  async function ended(failure) {
    token = ""; cleanAddress();
    let data = null;
    try { data = await api("status"); } catch { /* the form below still works without it */ }
    if (data?.signedIn || (data?.account && data.joinable?.length)) return show(data);
    emailView(data, `${failure.state === "used" ? "That link was already used." : "That link no longer works."} Enter your email and we'll send you a new one.`);
  }

  // ---- On the plan

  function memberView(data, message = "") {
    const { plan, member } = data, term = plan.terms.find((entry) => entry.cadence === member.cadence) || plan.terms[0], shop = shopName(data);
    const facts = node("dl", { class: "ww-ship-facts" });
    const fact = (label, ...value) => { if (value.some(Boolean)) facts.append(node("div", {}, node("dt", {}, label), node("dd", {}, value))); };
    const change = plan.collect === "card" && button(member.card ? "Change card" : "Add a card", () => press(change, "Opening the card page…", async () => {
      const next = safeLink((await api("card", {})).checkoutUrl);
      if (!next) throw new Error("The card page could not be opened. Try again in a minute.");
      trip.start(); location.assign(next);
    }), member.card ? "ww-ship-link" : "ww-ship-button");
    fact(local(plan) ? "Next delivery" : "Next box", member.nextShipAt ? new Date(member.nextShipAt) > new Date() ? "Around " + date(member.nextShipAt) : "Soon" : "");
    fact(local(plan) ? "Delivered" : "Ships", term?.label);
    fact(local(plan) ? "Delivery" : "Shipping", price(plan), freeOver(plan) && node("small", {}, freeOver(plan)));
    if (plan.collect === "card" && member.card) fact("Card", cardName(member.card), node("div", {}, change));
    const waiting = (data.waiting || []).flatMap((order) => order.lines);
    const when = (line) => line.stage === "in_progress" ? "In the shop. It goes in your next box."
      : line.stage === "on_hold" ? line.releaseAt ? `Ordered from the distributor. Out ${date(line.releaseAt)}.` : "Ordered from the distributor."
        : line.waiting ? line.releaseAt ? `Not out yet. Out ${date(line.releaseAt)}.` : "Not out yet." : "";
    const FEES = { none: "Free shipping", charged: "charged to your card", paid: "paid", invoiced: "invoice emailed", pending: "being charged", failed: "the payment didn't go through; the shop will be in touch", recorded: "billed by the shop", waived: "nothing to pay" };
    const box = (shipment) => {
      const invoice = shipment.invoiceUrl && safeLink(shipment.invoiceUrl);
      return node("li", {}, node("strong", {}, `${date(shipment.shippedAt)} · ${shipment.itemCount} item${shipment.itemCount === 1 ? "" : "s"}`),
        node("small", {}, shipment.feeStatus === "none" ? shipment.deliveryMethod === "local" ? "Free delivery" : FEES.none : `${money(shipment.feeAmount, shipment.currency)} ${shipment.deliveryMethod === "local" ? "delivery" : "shipping"}: ${FEES[shipment.feeStatus] || shipment.feeStatus}`),
        shipment.tracking && node("small", {}, "Tracking: " + shipment.tracking), invoice && node("a", { href: invoice, rel: "noopener noreferrer", target: "_blank" }, "Pay invoice"));
    };
    page(heading(plan.name), message && note(message),
      lead(local(plan) ? `${shop} brings your orders to you together ${often(term)}. While you're signed in here there's no delivery to pay at checkout.` : `Your orders ship together ${often(term)}. While you're signed in here there's no shipping to pay at checkout.`),
      plan.collect === "card" && !member.card && node("div", { class: "ww-ship-panel" }, node("p", {}, local(plan) ? "Your plan needs a card before your next delivery." : "Your plan needs a card before your next box can ship."), change),
      facts, node("h2", {}, "In your next box"),
      waiting.length ? node("ul", { class: "ww-ship-list" }, waiting.map((line) => node("li", {}, node("strong", {}, `${line.remaining} × ${[line.title, line.variantLabel].filter(Boolean).join(" - ")}`), when(line) && node("small", {}, when(line)))))
        : node("p", {}, "Nothing is waiting right now. What you order next goes here."),
      data.shipments?.length ? [node("h2", {}, "Boxes sent"), node("ul", { class: "ww-ship-list" }, data.shipments.map(box))] : null,
      node("div", { class: "ww-ship-actions" }, node("a", { class: "ww-ship-button", href: "/shop/" }, "Go to the shop"), !data.account && signOut()),
      node("p", { class: "ww-ship-small" }, `To change or leave your plan, contact ${shop === "The shop" ? "the shop" : shop}.`));
  }
  function signOut() {
    const control = button("Sign out", () => press(control, "Signing out…", async () => { await api("logout", {}); remember({}); await load(); }), "ww-ship-button ww-ship-quiet");
    return control;
  }

  function show(data, message = "") {
    remember(data);
    const back = trip.over();
    if (!data.signedIn) return data.account && data.joinable?.length ? joinView({ ...data, member: { email: data.account, status: "invited", card: null } }, { plans: data.joinable }) : emailView(data);
    if (!data.plan) return page(heading("Shipping plan"), note(`This shipping plan is no longer offered. Contact ${data.siteName || "the shop"}.`), !data.account && node("div", { class: "ww-ship-actions" }, signOut()));
    if (data.member.status === "invited") {
      joinView(data);
      if (back) root.querySelector("h1").after(note("No card was added yet, so you're not on the plan. You can try again here."));
      return;
    }
    memberView(data, message || (back && data.member.card ? "Your card is saved and you're on the plan." : ""));
  }
  async function load(search = "", message = "") {
    page(heading("Shipping plan"), node("p", { role: "status" }, "Loading…"));
    try { show(await api("status", null, search), message); }
    catch (error) { page(heading("Shipping plan"), note(error.message, true), node("div", { class: "ww-ship-actions" }, button("Try again", () => load(search, message)))); }
  }

  async function openLink() {
    try {
      const data = await api("link", { token });
      if (data.plan && data.member.status === "invited") joinView(data); else openView(data);
    } catch (failure) {
      // Only an answer about the link itself ends it. Anything else leaves the button, which says what went wrong when pressed.
      if (failure.status === 410) await ended(failure); else openView(null);
    }
  }
  wearSite();
  // Signed in or out from the website's menu while this page is open.
  window.addEventListener("ww:customer-session", () => { if (!token) load(); });
  if (token) openLink();
  else if (opened) {
    cleanAddress();
    api("status").then((data) => data.signedIn || data.account ? show(data) : emailView(data, "Part of that link is missing. Open it again from the email, or ask for a new one here."), () => load());
  } else load(setup ? "?setup=" + encodeURIComponent(setup) : "");
})();
