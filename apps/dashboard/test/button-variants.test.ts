import { expect, test } from "vitest";
import { buttonVariants } from "@/components/ui/button";

test("an outline link keeps its border colour (the base border-transparent is merged away)", () => {
  const classes = buttonVariants({ variant: "outline" }).split(" ");
  expect(classes).toContain("border-input");
  expect(classes).not.toContain("border-transparent");
});
