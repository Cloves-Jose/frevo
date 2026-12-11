import { act, fireEvent, render, screen } from "@testing-library/react";
import { House, List } from "lucide-react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { Sidebar, SidebarNote, type SidebarItem } from "../../../../src/shared/ui/sidebar";

const ITEMS: SidebarItem[] = [
  { path: "/", label: "Visão geral", icon: <House /> },
  { path: "/trafego", label: "Tráfego ao vivo", icon: <List /> },
];

function renderSidebarAt(path: string): void {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar
        label="Menu do painel"
        brand={{ icon: <House />, title: "frevo", subtitle: "proxy local" }}
        items={ITEMS}
        footer={<SidebarNote icon={<span />} label="Ao vivo" />}
      />
    </MemoryRouter>,
  );
}

function toggleButton(): HTMLElement {
  return screen.getByRole("button", { name: /menu$/ });
}

function focusLink(name: string): void {
  act(() => {
    screen.getByRole("link", { name }).focus();
  });
}

describe("Sidebar", () => {
  it("começa recolhida, com o botão que a expande", () => {
    renderSidebarAt("/");

    expect(toggleButton().getAttribute("aria-label")).toBe("Expandir menu");
    expect(toggleButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("expande pelo botão, que passa a recolhê-la", () => {
    renderSidebarAt("/");

    fireEvent.click(toggleButton());

    expect(toggleButton().getAttribute("aria-label")).toBe("Recolher menu");
    expect(toggleButton().getAttribute("aria-expanded")).toBe("true");
  });

  it("marca o item da rota atual", () => {
    renderSidebarAt("/trafego");

    expect(screen.getByRole("link", { name: "Tráfego ao vivo" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Visão geral" }).getAttribute("aria-current")).toBeNull();
  });

  it("recolhida, mostra o rótulo do item focado num tooltip", async () => {
    renderSidebarAt("/");

    focusLink("Tráfego ao vivo");

    expect((await screen.findByRole("tooltip")).textContent).toBe("Tráfego ao vivo");
  });

  it("expandida, não repete num tooltip o rótulo que já está à vista", () => {
    renderSidebarAt("/");
    fireEvent.click(toggleButton());

    focusLink("Tráfego ao vivo");

    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("anuncia o aviso do rodapé ao leitor de tela", () => {
    renderSidebarAt("/");

    expect(screen.getByRole("status").textContent).toBe("Ao vivo");
  });

  it("dá nome ao menu para o leitor de tela", () => {
    renderSidebarAt("/");

    expect(screen.getByRole("navigation", { name: "Menu do painel" })).toBeDefined();
  });
});
