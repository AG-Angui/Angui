import { expect, test, type Page, type Request } from "@playwright/test";

export const networkChangedError = "net::ERR_NETWORK_CHANGED";

export async function openAppPage(
  page: Page,
  path: string,
  onRetry?: (interruptedAssets: ReadonlySet<string>) => void,
) {
  const interruptedAssets = new Set<string>();
  const recordInterruptedAsset = (request: Request) => {
    if (
      ["script", "stylesheet"].includes(request.resourceType()) &&
      request.failure()?.errorText === networkChangedError &&
      new URL(request.url()).origin === new URL(page.url()).origin
    ) {
      interruptedAssets.add(request.url());
    }
  };
  page.on("requestfailed", recordInterruptedAsset);
  try {
    await page.goto(path);
  } finally {
    page.off("requestfailed", recordInterruptedAsset);
  }
  if (interruptedAssets.size === 0) return;

  // Chromium can abort the module graph before React mounts when the network changes.
  test.info().annotations.push({
    type: "navigation-retry",
    description: `Reloaded ${path} after ${networkChangedError} interrupted ${interruptedAssets.size} assets`,
  });
  onRetry?.(interruptedAssets);
  await page.reload();
}

/** Wait until the unauthenticated login shell is interactive. */
export async function openLoginShell(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "安归 · 统一身份入口" }),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "身份入口" })).toBeVisible();
}

export async function openFamilyLogin(page: Page) {
  await openLoginShell(page);
  const familyEntry = page.getByRole("button", { name: /家属 \/ 知情人/ });
  await expect(familyEntry).toBeVisible();
  await familyEntry.click();
  const loginDialog = page.getByRole("dialog", { name: "家属 / 知情人登录" });
  await expect(loginDialog).toBeVisible();
  return loginDialog;
}
