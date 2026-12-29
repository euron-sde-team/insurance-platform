import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Icon } from "./icons";
import {
  BreakDown,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  FilterBar,
  Logo,
  MoneyStat,
  NextActionTag,
  PageHeader,
  ProgressBar,
  Skeleton,
  StatusChip,
} from "./ui";

describe("Logo", () => {
  it("renders the wordmark in the default ink colour", () => {
    render(<Logo />);
    const wordmark = screen.getByText("ShieldSure");
    expect(wordmark).toHaveClass("text-ink");
    expect(wordmark).not.toHaveClass("text-white");
  });

  it("renders light styling and a custom size", () => {
    const { container } = render(<Logo size={20} light />);
    expect(screen.getByText("ShieldSure")).toHaveClass("text-white");
    expect(container.querySelector("svg")).toHaveAttribute("width", "20");
  });
});

describe("StatusChip", () => {
  it("maps statuses to tone classes and pretty labels", () => {
    render(<StatusChip status="pending_approval" />);
    const chip = screen.getByText("Pending approval");
    expect(chip).toHaveClass("chip", "chip-amber");
  });

  it("renders the blue fallback tone", () => {
    render(<StatusChip status="referred" />);
    expect(screen.getByText("Referred")).toHaveClass("chip-blue");
  });
});

describe("PageHeader", () => {
  it("renders eyebrow, title, lede and action", () => {
    render(<PageHeader eyebrow="Quotes" title="Quote workspace" lede="Rate and decide." action={<button>New</button>} />);
    expect(screen.getByText("Quotes")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Quote workspace" })).toBeTruthy();
    expect(screen.getByText("Rate and decide.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New" })).toBeTruthy();
  });

  it("renders without lede or action", () => {
    render(<PageHeader eyebrow="Audit" title="Audit trail" />);
    expect(screen.getByRole("heading", { name: "Audit trail" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("FilterBar", () => {
  it("reports query and status changes and marks the active status", () => {
    const onQuery = vi.fn();
    const onStatus = vi.fn();
    render(
      <FilterBar
        query=""
        onQuery={onQuery}
        status="draft"
        onStatus={onStatus}
        statuses={["all", "draft", "submitted"]}
        count={1}
        total={3}
        placeholder="Search quotes"
      />,
    );
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "meera" } });
    expect(onQuery).toHaveBeenCalledWith("meera");
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onStatus).toHaveBeenCalledWith("all");
    expect(screen.getByRole("button", { name: "Draft" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 of 3 shown")).toBeTruthy();
    expect(screen.getByPlaceholderText("Search quotes")).toBeTruthy();
  });
});

describe("ProgressBar", () => {
  it("calculates the percentage and caps at 100", () => {
    const { rerender } = render(<ProgressBar paid={50} total={200} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
    rerender(<ProgressBar paid={300} total={200} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });

  it("shows zero for a zero total and forwards className", () => {
    const { container } = render(<ProgressBar paid={10} total={0} className="mt-2" />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(container.firstChild).toHaveClass("mt-2");
  });
});

describe("NextActionTag", () => {
  it("renders an icon and label", () => {
    render(<NextActionTag icon="check" label="Record payment" />);
    expect(screen.getByText("Record payment")).toBeTruthy();
  });
});

describe("Card", () => {
  it("renders a titled card with its header action", () => {
    render(<Card title="Summary" right={<span>extra</span>}>Body</Card>);
    expect(screen.getByRole("heading", { name: "Summary" })).toBeTruthy();
    expect(screen.getByText("extra")).toBeTruthy();
    expect(screen.getByText("Body")).toBeTruthy();
  });

  it("renders without a header when no title is given", () => {
    render(<Card>Only body</Card>);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Only body")).toBeTruthy();
  });
});

describe("Field", () => {
  it("wraps children in a labelled control", () => {
    render(<Field label="Customer name"><input /></Field>);
    expect(screen.getByText("Customer name")).toBeTruthy();
    expect(screen.getByRole("textbox")).toBeTruthy();
  });
});

describe("EmptyState", () => {
  it("renders title, hint and the default icon", () => {
    render(<EmptyState title="Nothing here" hint="Try a different filter" />);
    expect(screen.getByText("Nothing here")).toBeTruthy();
    expect(screen.getByText("Try a different filter")).toBeTruthy();
  });

  it("renders without a hint and honours a custom icon", () => {
    render(<EmptyState title="No claims" icon="claims" />);
    expect(screen.getByText("No claims")).toBeTruthy();
    expect(screen.queryByText("Try a different filter")).toBeNull();
  });
});

describe("ErrorBanner", () => {
  it("renders nothing for a null message and an alert for a message", () => {
    const { rerender } = render(<ErrorBanner message={null} />);
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<ErrorBanner message="Server unavailable" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Server unavailable");
  });

  it("shows a Retry button when onRetry is given and calls it", () => {
    const onRetry = vi.fn();
    render(<ErrorBanner message="Server unavailable" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows no Retry button without onRetry", () => {
    render(<ErrorBanner message="Server unavailable" />);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});

describe("BreakDown", () => {
  it("renders one bullet per line", () => {
    render(<BreakDown lines={["Base $18,000.00", "Tax $3,240.00"]} />);
    expect(screen.getByText("Base $18,000.00")).toBeTruthy();
    expect(screen.getByText("Tax $3,240.00")).toBeTruthy();
  });
});

describe("Skeleton", () => {
  it("renders the requested number of lines with alternating widths", () => {
    const { container } = render(<Skeleton lines={2} />);
    const bars = container.querySelectorAll(".animate-pulse");
    expect(bars).toHaveLength(2);
    expect(bars[0]).toHaveClass("w-full");
    expect(bars[1]).toHaveClass("w-3/4");
    expect(screen.getByLabelText("Loading")).toHaveAttribute("aria-busy", "true");
  });

  it("defaults to three lines", () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(3);
  });
});

describe("MoneyStat", () => {
  it("renders a label and value", () => {
    render(<MoneyStat label="Premium" value="$18,000.00" />);
    expect(screen.getByText("Premium")).toBeTruthy();
    expect(screen.getByText("$18,000.00")).toBeTruthy();
  });
});

describe("Icon", () => {
  it("renders every icon name without error", () => {
    const names = [
      "dashboard", "products", "quotes", "policies", "claims", "search", "car", "wallet",
      "check", "alert", "clock", "arrowRight", "refresh", "plus", "audit", "download",
    ] as const;
    for (const name of names) {
      const { container, unmount } = render(<Icon name={name} size={18} className="custom" />);
      const svg = container.querySelector("svg");
      expect(svg).toBeTruthy();
      expect(svg).toHaveAttribute("width", "18");
      expect(svg).toHaveClass("custom");
      unmount();
    }
  });

  it("defaults to size 20", () => {
    const { container } = render(<Icon name="check" />);
    expect(container.querySelector("svg")).toHaveAttribute("width", "20");
  });
});
