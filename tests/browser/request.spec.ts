import { test, expect } from "@playwright/test";

test("a creator can recover from model failure, then see why a reviewer rejected the request", async ({
  page,
}) => {
  // Exercise the worker failure path without relying on the external model CDN.
  await page.route("**/extract-worker.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "self.onmessage = () => self.postMessage({error: 'Model is unavailable.'});",
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "New request" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "From a note" }).click();
  const note = "Do not grant access until the data owner approves.";
  await dialog.getByLabel("Source note").fill(note);
  await dialog.getByRole("button", { name: "Prepare draft" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Model is unavailable.");
  await dialog.getByRole("button", { name: "Use note directly" }).click();
  await expect(dialog.getByLabel("Description")).toHaveValue(note);
  await dialog.getByText("Compare with source note").click();
  await expect(dialog.locator("details p")).toHaveText(note);
  await dialog.getByLabel("Title").fill("Dashboard access for the review");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByRole("status")).toContainText("Submitted for review");
  await page.getByLabel("Workspace role").selectOption("Reviewer");
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await dialog
    .getByLabel("Reason (optional)")
    .fill("Please name the data owner.");
  await dialog.getByRole("button", { name: "Confirm rejection" }).click();
  await expect(page.locator(".timeline")).toContainText(
    "Please name the data owner.",
  );
  await page.getByLabel("Workspace role").selectOption("Creator");
  await expect(
    page.getByRole("button", { name: "Cancel request" }),
  ).toBeEnabled();
  await page.reload();
  await expect(page.locator(".detail h3")).toHaveText(
    "Dashboard access for the review",
  );
  await expect(page.locator(".detail .badge")).toHaveText("Rejected");
  await expect(page.locator(".timeline")).toContainText(
    "Please name the data owner.",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
