import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

function renderDialog(props: { showCloseButton?: boolean } = {}) {
  render(
    <Dialog open>
      <DialogContent {...props}>
        <DialogTitle>Example</DialogTitle>
      </DialogContent>
    </Dialog>
  );
}

describe("DialogContent", () => {
  it("renders a close button by default", () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Close" })).toBeDefined();
  });

  it("omits the close button when showCloseButton is false", () => {
    renderDialog({ showCloseButton: false });
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });
});
