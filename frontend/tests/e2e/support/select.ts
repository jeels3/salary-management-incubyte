import { expect, type Locator, type Page } from "@playwright/test";

export async function selectDropdownOption(
  page: Page,
  container: Locator,
  fieldLabel: string,
  optionLabel: string | RegExp,
): Promise<void> {
  const trigger = container.getByRole("combobox", { name: fieldLabel });
  await trigger.click();
  const listbox = page.getByRole("listbox", { name: fieldLabel });
  await expect(listbox).toBeVisible();
  const triggerBox = await trigger.boundingBox();
  const listboxBox = await listbox.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(listboxBox).not.toBeNull();
  expect(listboxBox!.y).toBeGreaterThanOrEqual(triggerBox!.y + triggerBox!.height - 1);
  await listbox.getByRole("option", { name: optionLabel, exact: typeof optionLabel === "string" }).click();
  await expect(listbox).toHaveCount(0);
}
