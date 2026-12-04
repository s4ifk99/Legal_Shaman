import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isRemovedResourceUrl,
  rewriteResourceUrl,
  rewriteResourceUrlsInText,
} from "./url-rewrites";

test("rewrites the FMC find-a-mediator 404", () => {
  assert.equal(
    rewriteResourceUrl("https://www.familymediationcouncil.org.uk/find-a-mediator/"),
    "https://www.familymediationcouncil.org.uk/find-local-mediator/",
  );
});

test("ignores trailing slashes and www aliases", () => {
  assert.equal(
    rewriteResourceUrl("http://citizensadvice.org.uk/about-us/contact-us/contact-us/advice-line"),
    "https://www.citizensadvice.org.uk/about-us/contact-us/",
  );
});

test("leaves unknown live URLs unchanged", () => {
  assert.equal(
    rewriteResourceUrl("https://www.nationaldebtline.org/"),
    "https://www.nationaldebtline.org/",
  );
});

test("rewrites Advicenow /guides/ paths", () => {
  assert.equal(
    rewriteResourceUrl("https://www.advicenow.org.uk/guides/how-access-free-legal-help"),
    "https://www.advicenow.org.uk/get-help/legal-advice-and-helplines",
  );
});

test("flags removed hosts and strips them from prose", () => {
  assert.equal(isRemovedResourceUrl("https://migrantlegalsupport.org/help"), true);
  assert.equal(
    rewriteResourceUrlsInText("See https://migrantlegalsupport.org/ and Citizens Advice."),
    "See  and Citizens Advice.",
  );
});

test("rewrites URLs inside wiki or source prose", () => {
  const out = rewriteResourceUrlsInText(
    "Call the [Adviceline](https://www.citizensadvice.org.uk/about-us/contact-us/contact-us/advice-line/).",
  );
  assert.equal(
    out,
    "Call the [Adviceline](https://www.citizensadvice.org.uk/about-us/contact-us/).",
  );
});
