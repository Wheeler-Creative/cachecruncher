// The one way website code hides and shows an element: the source of two small functions, written into every browser
// script a website runs that hides something. scripts/sites/site-hide.test.mjs fails when one sets hidden any other way.
// A website carries this file as scripts/site-hide.js, beside the page scripts that import it (messages-site.js,
// signup-forms-site.js), so it is on the lists of website files (scripts/upgrade-site-runtime.mjs RUNTIME_FILES).
//
// The hidden attribute alone loses to a website's own CSS: img { display: block } or a { display: inline-flex } beats
// it, so a "hidden" empty picture drew its alt text (busebabadag.com, 2026-12-19: "Dracula" in a row with no picture)
// and a "hidden" Tickets button still showed. wwHide(node, true) also sets display: none !important on the element
// itself, which no stylesheet rule can beat, keeping the inline display the element had in data-ww-display (empty when
// it had none, "none" when the page itself had hidden it that way, a trailing "!" when it was important);
// wwHide(node, false) gives exactly that back, so an element the page hid itself stays hidden. An element with no
// data-ww-display was not hidden by us: showing it only clears the hidden attribute.
//
// Known and accepted (2026-12-19): a website's own script that shows something the platform hid, by clearing the
// hidden attribute or by a class, no longer shows it, since the inline none stays (setting el.style.display does).
// If a real case appears, add a watcher on the hidden attribute here.
//
// One element, one script: app.js takes a new version of this helper only when a website is recomposed on a build,
// while site-modules.js takes it with the nightly website update, so the two can carry different versions for a while.
// An element hidden by one and shown by the other could stay hidden; no element is shared between them today, and
// none may be.
//
// The scripts under /_account/assets/ keep the hidden attribute: they draw only inside their page's own section, whose
// stylesheet makes it win (customer-account.css .ww-customer-account [hidden], member-door.css .md [hidden], both
// display: none !important), and scripts/sites/site-hide.test.mjs checks those rules are there.
//
// wwEmpty(node, keepLabel) is for a field of a templated row (a card cloned from one of the page's own rows) that has
// nothing to show: besides hiding it, it drops the words and picture the template row carried (a picture's src, srcset,
// sizes, lazy-load copies, a <picture>'s sources, and alt; title, aria-label, datetime; its text), so no other row's
// words or photograph are left on it. wwPicture(img, src, alt) fills a templated picture: a browser draws srcset before
// src, so without it a row with its own picture still drew the template row's photograph. keepLabel keeps the text of a control whose
// words are its own (a "Tickets" button), not the row's, so it reads the same when a later row shows it again.
//
// Written compactly: app.js ships on every page and has a size budget (scripts/migration/behaviour-contract.test.mjs).
// site-modules.js has each runtime carry its own copy (a var, so the copies agree), since tests run each on its own;
// app.js carries wwHide once for all of its parts; the messages box and sign-up forms carry it in their own scripts.
export const SITE_HIDE_SOURCE = `
  var wwHide=function(n,h){if(!n||!n.style)return;var s=n.style,a="data-ww-display";if(h){if(!n.hasAttribute(a)){var d=s.getPropertyValue("display");n.setAttribute(a,d?d+(s.getPropertyPriority("display")?"!":""):"")}n.hidden=true;s.setProperty("display","none","important");return}n.hidden=false;if(!n.hasAttribute(a))return;var k=n.getAttribute(a);n.removeAttribute(a);if(k)s.setProperty("display",k.replace(/!$/,""),/!$/.test(k)?"important":"");else s.removeProperty("display")};
`;
export const SITE_EMPTY_SOURCE = `${SITE_HIDE_SOURCE}
  var wwPicture=function(n,v,t){var p=n.parentNode;if(p&&p.tagName==="PICTURE")Array.prototype.slice.call(p.querySelectorAll("source")).forEach(function(x){x.remove()});["srcset","sizes","data-src","data-srcset","title","aria-label"].forEach(function(a){n.removeAttribute(a)});if(v!==undefined){n.src=v;n.alt=t;wwHide(n,false)}};
  var wwEmpty=function(n,k){if(!n)return;wwHide(n,true);if(n.tagName==="IMG"){wwPicture(n);n.removeAttribute("src");n.alt=""}else if(!k)n.textContent="";["title","aria-label","datetime"].forEach(function(a){n.removeAttribute(a)})};
`;
