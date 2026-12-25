// The review page of a shop's own website (/order-review/), three things at one address:
// - the page a review request links to (#r=<token>): it loads what the buyer bought and posts their reviews; with
//   &stop=1 it offers a button that stops the shop's review requests;
// - the form a product page's "Write a review" opens (?product=<its page>): stars, words, a name and an email address.
//   Nothing is published from it: the writer is emailed a link;
// - the form a product page's "Ask a question" opens (?ask=<its page>): a name, an email address and the question;
// - the page that emailed link opens (#c=<token>), with the button that publishes the review or sends the question.
//   Opening a link alone never publishes, sends or stops anything, since mail programs open links to check them.
// A buyer can add photos to their review from either emailed link (up to three: JPEG, PNG or WebP, 8 MB each).
// A token is read from the address and taken out of it at once. Every call goes through the website's own server
// (/api/order-review/..., scripts/commerce/review-runtime.mjs).
(() => {
  const root = document.querySelector("[data-ww-review]");
  if (!root) return;
  const asked = new URLSearchParams(location.search);
  const fromLink = new URLSearchParams(location.hash.slice(1));
  const key = (value) => (/^[0-9a-f]{64}$/.test(value || "") ? value : "");
  // What this page is for: the address says first, then what this tab was opened for before a reload.
  let kind = asked.has("product") ? "write" : asked.has("ask") ? "ask" : key(fromLink.get("c")) ? "confirm" : key(fromLink.get("r")) ? "order" : "";
  let token = kind === "confirm" ? key(fromLink.get("c")) : kind === "order" ? key(fromLink.get("r")) : "";
  let stopping = kind === "order" && fromLink.get("stop") === "1";
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  // A reload of this tab keeps working once the token is out of the address.
  try {
    if (token) sessionStorage.setItem("ww-review", JSON.stringify({ token, stopping, kind }));
    else if (!kind) {
      const kept = JSON.parse(sessionStorage.getItem("ww-review") || "{}");
      token = key(kept.token); stopping = kept.stopping === true; kind = token ? (kept.kind === "confirm" ? "confirm" : "order") : "";
    }
  } catch { /* storage may be unavailable */ }

  const node = (tag, text = "", props = {}) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    for (const [name, value] of Object.entries(props)) {
      if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
      else if (value === true) element.setAttribute(name, "");
      else if (value !== false && value != null) element.setAttribute(name, value);
    }
    return element;
  };
  const show = (...children) => { root.replaceChildren(...children.filter(Boolean)); };
  const message = (text, error = false) => node("p", text, { role: error ? "alert" : "status" });
  async function api(action, body = {}) {
    const response = await fetch("/api/order-review/" + action, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...(token ? { token } : {}), ...body }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { status: response.status });
    return data;
  }
  const storeLink = () => { const line = node("p"); line.append(node("a", "Visit the store", { href: "/shop/" })); return line; };
  const labelled = (text, field) => { const label = node("label", text); label.append(field); return label; };
  const fail = (status, text, focus) => { status.textContent = text; status.setAttribute("role", "alert"); focus?.focus(); };

  // ---- Photos, for a buyer's review ---------------------------------------------------------------------------------
  const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"], PHOTO_BYTES = 8 * 1024 * 1024;
  // One photo to the website's server as its bytes; the link's token says whose review, the product which one.
  async function sendPhoto(file, product = "") {
    if (!PHOTO_TYPES.includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP photo.");
    if (file.size > PHOTO_BYTES) throw new Error("A photo can be up to 8 MB.");
    const response = await fetch("/api/order-review/photo", { method: "POST", credentials: "same-origin",
      headers: { "content-type": file.type, "x-review-token": token, ...(product ? { "x-review-product": encodeURIComponent(product) } : {}) }, body: file });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The photo could not be added. Please try again.");
    return data;
  }
  // Sends the chosen photos one at a time. Answers how many were added and why any were not.
  async function sendPhotos(files, product, status) {
    let added = 0; const problems = [];
    for (const [index, file] of files.entries()) {
      status.setAttribute("role", "status"); status.textContent = `Adding photo ${index + 1} of ${files.length}…`;
      try { await sendPhoto(file, product); added += 1; } catch (error) { problems.push(`${file.name}: ${error.message}`); }
    }
    return { added, problems };
  }
  const photoWords = (count) => (count === 1 ? "1 photo" : `${count} photos`);
  const photoInput = (id) => node("input", "", { type: "file", id, accept: PHOTO_TYPES.join(","), multiple: true });
  // "Add photos" for a review already published (the page an emailed confirmation opens, once it is a buyer's).
  function photoAdder(data) {
    let has = Number(data.photos) || 0;
    const limit = Number(data.photoLimit) || 3;
    const section = node("section", "", { class: "ww-review-product", "aria-labelledby": "photos-title" });
    const input = photoInput("review-photos");
    const button = node("button", "Add photos", { type: "button", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    const room = node("p", "", { class: "ww-review-help" });
    const paint = () => {
      room.textContent = has >= limit ? `Your review has ${photoWords(has)}, the most it can have.` : has ? `Your review has ${photoWords(has)}. You can add ${photoWords(limit - has)} more.` : `You can add up to ${photoWords(limit)}: JPEG, PNG or WebP, up to 8 MB each.`;
      input.disabled = button.disabled = has >= limit;
    };
    button.addEventListener("click", async () => {
      const files = [...(input.files || [])];
      if (!files.length) { fail(status, "Choose a photo first.", input); return; }
      if (files.length > limit - has) { fail(status, `Choose ${photoWords(limit - has)} at most.`, input); return; }
      button.disabled = true;
      const result = await sendPhotos(files, "", status);
      has += result.added; input.value = ""; paint();
      status.setAttribute("role", result.problems.length ? "alert" : "status");
      status.textContent = [result.added ? `${photoWords(result.added)} added to your review.` : "", ...result.problems].filter(Boolean).join(" ");
    });
    section.append(node("h2", "Add photos (optional)", { id: "photos-title" }), node("p", "Because you bought this, you can show other shoppers what it looks like.", { class: "ww-review-help" }),
      labelled("Photos of what you bought", input), room, button, status);
    paint();
    return section;
  }

  function unavailable(text, heading = "Review your order") {
    show(node("h1", heading), message(text, true), storeLink());
  }

  function stopView(shop) {
    const button = node("button", "Stop review requests", { type: "button", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api("stop");
        try { sessionStorage.removeItem("ww-review"); } catch { /* ignore */ }
        show(node("h1", "Review requests stopped"), message(`${shop} won't ask you for reviews again.`), storeLink());
      } catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; }
    });
    show(node("h1", "Stop review requests?"), node("p", `${shop} asks each buyer once for a review of what they bought. Press the button and ${shop} won't ask you again.`), button, status);
  }

  // Five stars as radio buttons: the arrow keys move between them, and each says its number.
  function starPicker(product, index, chosen) {
    const fieldset = node("fieldset", "", { class: "ww-review-stars" });
    // "Your rating" under the product's own heading; a screen reader hears which product, as the stars have no heading.
    const legend = node("legend", "Your rating");
    legend.append(node("span", ` for ${product.title}`, { class: "ww-review-hidden" }));
    fieldset.append(legend);
    const row = node("div", "", { class: "ww-review-star-row" });
    const said = node("span", "", { class: "ww-review-star-words", "aria-hidden": "true" });
    const labels = [];
    const paint = (value) => {
      labels.forEach((label, at) => label.classList.toggle("on", at < value));
      said.textContent = value ? `${value} out of 5` : "Not rated";
    };
    for (let value = 1; value <= 5; value += 1) {
      const input = node("input", "", { type: "radio", name: `rating-${index}`, value: String(value), id: `rating-${index}-${value}`, checked: chosen === value });
      const label = node("label", "", { for: input.id });
      label.append(node("span", "★", { "aria-hidden": "true" }), node("span", value === 1 ? "1 star" : `${value} stars`, { class: "ww-review-hidden" }));
      input.addEventListener("change", () => paint(value));
      labels.push(label);
      row.append(input, label);
    }
    fieldset.append(row, said);
    paint(chosen || 0);
    return fieldset;
  }

  const productHead = (product, id) => {
    const head = node("div", "", { class: "ww-review-product-head" });
    if (product.image) head.append(node("img", "", { src: product.image, alt: "", width: "72", height: "72", loading: "lazy" }));
    head.append(node("h2", product.title, { id }));
    return head;
  };

  function formView(data) {
    const form = node("form", "", { class: "ww-review-form", novalidate: true });
    const photoLimit = Number(data.photoLimit) || 3, pickers = [];
    const sections = data.products.map((product, index) => {
      const section = node("section", "", { class: "ww-review-product", "aria-labelledby": `product-${index}` });
      const title = node("input", "", { type: "text", name: `title-${index}`, maxlength: "150", autocomplete: "off", value: product.review?.title || "" });
      const words = node("textarea", "", { name: `body-${index}`, maxlength: "5000", rows: "4" });
      words.value = product.review?.body || "";
      // A buyer's own photos of it: sent after the review is saved, for a product that was rated.
      const has = Number(product.review?.photos) || 0, room = Math.max(0, photoLimit - has);
      const photos = photoInput(`photos-${index}`); photos.disabled = room === 0; pickers.push({ input: photos, room });
      section.append(productHead(product, `product-${index}`), starPicker(product, index, product.review?.rating || 0), labelled("Headline (optional)", title), labelled("Your review (optional)", words),
        labelled("Photos (optional)", photos),
        node("p", room === 0 ? `Your review has ${photoWords(has)}, the most it can have.` : has ? `Your review has ${photoWords(has)}. You can add ${photoWords(room)} more.` : `Up to ${photoWords(photoLimit)}: JPEG, PNG or WebP, up to 8 MB each.`, { class: "ww-review-help" }));
      return section;
    });
    const name = node("input", "", { type: "text", name: "name", maxlength: "60", autocomplete: "name", value: data.name || "" });
    const already = data.products.some((product) => product.review);
    const button = node("button", already ? "Save changes" : data.products.length > 1 ? "Post your reviews" : "Post your review", { type: "submit", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    form.append(...sections, labelled("Your name as it shows", name),
      node("p", "Leave the name empty to show “A customer”.", { class: "ww-review-help" }),
      node("p", `Your stars, words and name show on ${data.shop}'s website, marked “Verified buyer”. Your email address is never shown. A product you don't rate isn't reviewed.`, { class: "ww-review-help" }),
      button, status);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const reviews = data.products.map((product, index) => ({
        key: product.key, rating: Number(form.querySelector(`input[name="rating-${index}"]:checked`)?.value || 0),
        title: form.elements[`title-${index}`].value, body: form.elements[`body-${index}`].value
      })).filter((review) => review.rating);
      if (!reviews.length) { fail(status, "Choose the stars for at least one product.", form.querySelector('input[type="radio"]')); return; }
      const chosen = data.products.map((product, index) => ({ product, files: [...(pickers[index].input.files || [])], room: pickers[index].room }))
        .filter((entry) => entry.files.length && reviews.some((review) => review.key === entry.product.key));
      const over = chosen.find((entry) => entry.files.length > entry.room);
      if (over) { fail(status, `Choose ${photoWords(over.room)} at most for ${over.product.title}.`, pickers[data.products.indexOf(over.product)].input); return; }
      button.disabled = true; status.setAttribute("role", "status"); status.textContent = "Saving…";
      try {
        const result = await api("save", { reviews, name: name.value });
        // The reviews are saved; their photos follow, and one that fails never loses the review.
        const photos = { added: 0, problems: [] };
        for (const entry of chosen) {
          const sent = await sendPhotos(entry.files, entry.product.key, status);
          photos.added += sent.added; photos.problems.push(...sent.problems);
        }
        doneView(data, result, photos);
      } catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; }
    });
    show(node("h1", "Review your order"), node("p", `Thank you for buying from ${data.shop}. Tell other shoppers what you think: honest reviews are welcome, good or bad.`), form,
      node("p", `You can come back to this page from the email to change what you wrote until ${new Date(data.until).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.`, { class: "ww-review-help" }));
  }

  function doneView(data, result, photos = { added: 0, problems: [] }) {
    const list = node("ul", "", { class: "ww-review-done" });
    for (const page of result.pages || []) {
      const item = node("li");
      item.append(node("a", `See your review of ${page.title}`, { href: page.key }));
      list.append(item);
    }
    const heading = node("h1", "Thank you", { tabindex: "-1" });
    show(heading, message(result.created ? `Your ${result.pages.length > 1 ? "reviews are" : "review is"} on ${data.shop}'s website now.` : `Your ${result.pages.length > 1 ? "reviews are" : "review is"} updated.`),
      photos.added ? node("p", `${photoWords(photos.added)} added.`) : null,
      photos.problems.length ? node("p", `Not added: ${photos.problems.join(" ")} You can add photos from the same link in your email.`, { role: "alert" }) : null, list,
      node("p", "You can change what you wrote from the same link in your email.", { class: "ww-review-help" }));
    heading.focus();
  }

  // ---- The website's form check ------------------------------------------------------------------------------------
  // The form anyone can open is held to the check this website's other forms use (reCAPTCHA or Turnstile, told with the
  // product). Its script is fetched only when the visitor first touches the form. Answers the fields to send with the
  // form: a token, "unavailable" when Google's script cannot load (the server then asks Google itself), or nothing when
  // the website has no check.
  function formChecker(check, form, action) {
    if (!check || !check.key) return { fields: async () => ({}), reset() {}, notice: null };
    const script = (src) => new Promise((resolve, reject) => {
      const element = node("script", "", { src, async: true });
      element.addEventListener("load", resolve); element.addEventListener("error", () => reject(new Error("unavailable")));
      document.head.append(element);
    });
    if (check.provider === "turnstile") {
      const box = node("div", "", { class: "ww-review-check" });
      let widget = null, loading = null;
      // A load that failed is let go, so the next try asks for the script again.
      const load = () => loading || (loading = script("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit").then(() => {
        widget = window.turnstile.render(box, { sitekey: check.key, action });
      }).catch((error) => { loading = null; throw error; }));
      form.addEventListener("focusin", () => { load().catch(() => {}); }, { once: true });
      return { notice: box, reset() { if (widget != null) window.turnstile.reset(widget); },
        async fields() {
          await load().catch(() => { throw new Error("The security check could not load. Check your connection and try again."); });
          const value = window.turnstile.getResponse(widget);
          if (!value) throw new Error("Complete the security check above the button, then try again.");
          return { "cf-turnstile-response": value };
        } };
    }
    const words = node("p", "This site is protected by reCAPTCHA and the Google ", { class: "ww-review-help ww-review-check-notice" });
    words.append(node("a", "Privacy Policy", { href: "https://policies.google.com/privacy", rel: "noopener", target: "_blank" }), " and ",
      node("a", "Terms of Service", { href: "https://policies.google.com/terms", rel: "noopener", target: "_blank" }), " apply.");
    const box = check.kind === "checkbox" ? node("div", "", { class: "ww-review-check" }) : null;
    const notice = node("div"); notice.append(...(box ? [box] : []), words);
    let loading = null, widget = null;
    const load = () => loading || (loading = script("https://www.google.com/recaptcha/api.js?render=" + (box ? "explicit" : encodeURIComponent(check.key)))
      .then(() => new Promise((resolve) => window.grecaptcha.ready(resolve)))
      .then(() => { if (box) widget = window.grecaptcha.render(box, { sitekey: check.key }); }));
    form.addEventListener("focusin", () => { load().catch(() => { loading = null; }); }, { once: true });
    return { notice, reset() { if (box && widget != null) window.grecaptcha.reset(widget); },
      async fields() {
        try { await load(); } catch { loading = null; return { "g-recaptcha-response": "unavailable" }; }
        if (box) {
          const value = window.grecaptcha.getResponse(widget);
          if (!value) throw new Error("Tick the “I'm not a robot” box above the button, then try again.");
          return { "g-recaptcha-response": value };
        }
        return { "g-recaptcha-response": await window.grecaptcha.execute(check.key, { action }).catch(() => "unavailable") };
      } };
  }

  // The fields every form anyone can open ends with: the writer's email address, and one people never see.
  function writerFields() {
    const email = node("input", "", { type: "email", name: "email", maxlength: "320", autocomplete: "email", required: true, inputmode: "email" });
    const trap = node("input", "", { type: "text", name: "website", tabindex: "-1", autocomplete: "off" });
    const hidden = node("div", "", { class: "ww-review-hidden", "aria-hidden": "true" });
    hidden.append(labelled("Leave this empty", trap));
    return { email, trap, hidden };
  }

  function sentView(address, button, after, days) {
    const top = node("h1", "Check your email", { tabindex: "-1" });
    show(top, message(`We sent a link to ${address}. Open it and press “${button}”.`),
      node("p", `${after} The link works for ${days} days. If the email doesn't arrive in a few minutes, look in your junk folder.`, { class: "ww-review-help" }), storeLink());
    top.focus();
  }

  // "Write a review" from a product page.
  function writeView(data) {
    const product = data.product;
    const form = node("form", "", { class: "ww-review-form", novalidate: true });
    const section = node("section", "", { class: "ww-review-product", "aria-labelledby": "product-0" });
    const title = node("input", "", { type: "text", name: "title", maxlength: "150", autocomplete: "off" });
    const words = node("textarea", "", { name: "body", maxlength: "5000", rows: "5" });
    const name = node("input", "", { type: "text", name: "name", maxlength: "60", autocomplete: "name" });
    const writer = writerFields();
    section.append(productHead(product, "product-0"), starPicker(product, 0, 0), labelled("Headline (optional)", title), labelled("Your review (optional)", words));
    const button = node("button", "Send my review", { type: "submit", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    const checker = formChecker(data.check, form, "review");
    form.append(section, labelled("Your name as it shows (optional)", name),
      node("p", "Leave the name empty to show “A customer”.", { class: "ww-review-help" }),
      labelled("Your email address", writer.email),
      node("p", `We email you a link to confirm it's you. Your review is published only after you press the button on the page that link opens. Your email address is never shown.`, { class: "ww-review-help" }),
      node("p", `If you bought this from ${data.shop} with the same email address, your review is marked “Verified buyer”. If you reviewed it before, this review replaces that one.`, { class: "ww-review-help" }),
      writer.hidden, checker.notice, button, status);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const rating = Number(form.querySelector('input[name="rating-0"]:checked')?.value || 0);
      if (!rating) { fail(status, "Choose from one to five stars.", form.querySelector('input[type="radio"]')); return; }
      const address = writer.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { fail(status, "Enter your email address.", writer.email); return; }
      button.disabled = true; status.setAttribute("role", "status"); status.textContent = "Sending…";
      try {
        const fields = await checker.fields();
        const result = await api("submit", { product: product.key, rating, title: title.value, body: words.value, name: name.value, email: address, website: writer.trap.value, ...fields });
        sentView(address, "Publish my review", "Your review is published only after you do.", result.confirmDays || data.confirmDays || 7);
      } catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; checker.reset(); }
    });
    show(node("h1", "Write a review"), node("p", `Tell other shoppers what you think of this. Honest reviews are welcome, good or bad.`), form);
  }

  // "Ask a question" from a product page.
  function askView(data) {
    const product = data.product, most = Number(data.questionMax) || 600;
    const form = node("form", "", { class: "ww-review-form", novalidate: true });
    const section = node("section", "", { class: "ww-review-product", "aria-labelledby": "product-0" });
    const question = node("textarea", "", { name: "question", maxlength: String(most), rows: "4", required: true, "aria-describedby": "question-room" });
    const room = node("p", `Up to ${most} characters.`, { class: "ww-review-help", id: "question-room" });
    question.addEventListener("input", () => { room.textContent = `${most - question.value.length} of ${most} characters left.`; });
    const name = node("input", "", { type: "text", name: "name", maxlength: "60", autocomplete: "name" });
    const writer = writerFields();
    section.append(productHead(product, "product-0"), labelled("Your question", question), room);
    const button = node("button", "Send my question", { type: "submit", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    const checker = formChecker(data.check, form, "question");
    form.append(section, labelled("Your name (optional)", name),
      node("p", "Only your first name shows with the question.", { class: "ww-review-help" }),
      labelled("Your email address", writer.email),
      node("p", `We email you a link to confirm it's you. Your question is sent to ${data.shop} only after you press the button on the page that link opens. Your email address is never shown.`, { class: "ww-review-help" }),
      node("p", `When ${data.shop} answers, the question and the answer show on this product's page, and the answer is emailed to you.`, { class: "ww-review-help" }),
      writer.hidden, checker.notice, button, status);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!question.value.trim()) { fail(status, "Write your question.", question); return; }
      const address = writer.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { fail(status, "Enter your email address.", writer.email); return; }
      button.disabled = true; status.setAttribute("role", "status"); status.textContent = "Sending…";
      try {
        const fields = await checker.fields();
        const result = await api("ask", { product: product.key, question: question.value, name: name.value, email: address, website: writer.trap.value, ...fields });
        sentView(address, "Send my question", `Your question is sent to ${data.shop} only after you do.`, result.confirmDays || data.confirmDays || 7);
      } catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; checker.reset(); }
    });
    show(node("h1", "Ask a question"), node("p", `Ask ${data.shop} about this product.`), form);
  }

  const starWords = (rating) => "★".repeat(rating) + "☆".repeat(5 - rating);
  const productLink = (product, words, anchor) => { const line = node("p"); line.append(node("a", words, { href: product.key + anchor })); return line; };

  // After the button was pressed (or on coming back to a link already used).
  function confirmedView(data) {
    try { if (data.kind !== "review" || !data.verified) sessionStorage.removeItem("ww-review"); } catch { /* ignore */ }
    if (data.kind === "question") {
      const top = node("h1", "Your question was sent", { tabindex: "-1" });
      show(top, message(`${data.shop} has your question about ${data.product.title}. When they answer, the question and the answer show on the product's page, and the answer is emailed to you.`),
        productLink(data.product, "Back to the product", ""));
      top.focus();
      return;
    }
    const heading = node("h1", data.published === false ? "Your review is saved" : "Your review is published", { tabindex: "-1" });
    show(heading,
      message(data.published === false
        ? `${data.shop} had hidden your earlier review of ${data.product.title}, so this one is not shown unless ${data.shop} publishes it.`
        : `Thank you. Your review of ${data.product.title} is on ${data.shop}'s website now${data.verified ? ", marked “Verified buyer”" : ""}.`),
      data.replaced ? node("p", "It replaced the review you wrote before.", { class: "ww-review-help" }) : null,
      productLink(data.product, "See the product's reviews", "#reviews"),
      data.verified ? photoAdder(data) : null);
    heading.focus();
  }

  // The page the emailed link opens: what was written, and the button that publishes it.
  function confirmView(data) {
    if (data.confirmed) { confirmedView(data); return; }
    const entry = data.entry || {}, question = data.kind === "question";
    const written = node("section", "", { class: "ww-review-product", "aria-label": "What you wrote" });
    written.append(node("h2", data.product.title));
    if (!question) {
      const starLine = node("p", "", { class: "ww-review-written-stars" });
      starLine.append(node("span", starWords(entry.rating), { "aria-hidden": "true" }), node("span", ` ${entry.rating} out of 5`));
      written.append(starLine);
      if (entry.title) written.append(node("p", entry.title, { class: "ww-review-written-title" }));
    }
    for (const part of String((question ? entry.question : entry.body) || "").split(/\n{2,}/).filter(Boolean)) written.append(node("p", part, { class: "ww-review-written-words" }));
    written.append(node("p", question ? `Shown as: ${String(entry.name || "").trim().split(/\s+/)[0] || "a shopper"}` : `Shown as: ${entry.name || "A customer"}`, { class: "ww-review-help" }));
    const button = node("button", question ? "Send my question" : "Publish my review", { type: "button", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    button.addEventListener("click", async () => {
      button.disabled = true; status.setAttribute("role", "status"); status.textContent = question ? "Sending…" : "Publishing…";
      try { confirmedView(await api("confirm")); }
      catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; }
    });
    if (question) {
      show(node("h1", "Send your question?"), node("p", `This is the question written for ${data.shop} with your email address. Press the button to send it.`), written, button, status,
        node("p", "If you didn't write this, close this page and nothing is sent.", { class: "ww-review-help" }));
      return;
    }
    show(node("h1", "Publish your review?"), node("p", `This is the review written for ${data.shop}'s website with your email address. Press the button to publish it.`), written, button, status,
      node("p", "If you didn't write this, close this page and nothing is published.", { class: "ww-review-help" }));
  }

  if (kind === "write") {
    api("product", { product: asked.get("product") || "" }).then((data) => {
      if (!data.write) unavailable("This shop is not taking reviews on its website.", "Write a review");
      else writeView(data);
    }).catch((error) => unavailable(error.message, "Write a review"));
    return;
  }
  if (kind === "ask") {
    api("product", { product: asked.get("ask") || "" }).then((data) => {
      if (!data.questions) unavailable("This shop is not taking questions on its website.", "Ask a question");
      else askView(data);
    }).catch((error) => unavailable(error.message, "Ask a question"));
    return;
  }
  if (kind === "confirm") {
    api("pending").then(confirmView).catch((error) => unavailable(error.message, "Confirm it's you"));
    return;
  }
  if (!token) { unavailable("Open this page from the link in the email you were sent."); return; }
  api("load").then((data) => {
    if (stopping) stopView(data.shop);
    else if (!data.products?.length) unavailable("There is nothing left to review from this order.");
    else formView(data);
  }).catch((error) => unavailable(error.message));
})();
