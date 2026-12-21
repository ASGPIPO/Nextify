export async function waitForHydration(page) {
  await page.locator(".dark-mode-toggle svg").waitFor();
}

export async function openSearch(page) {
  await waitForHydration(page);
  await page.keyboard.press("Control+k");
  await page.locator(".search-dialog").waitFor({ state: "visible" });
}
