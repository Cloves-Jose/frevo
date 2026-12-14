import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { AppSidebar } from "../../../src/widgets/app-sidebar";
import { FakeDashboard } from "../../support/fake-dashboard";

let dashboard: FakeDashboard;

function renderSidebar(): void {
  dashboard = new FakeDashboard();
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <MemoryRouter>
        <AppSidebar />
      </MemoryRouter>
    </TrafficConnectionContext>,
  );
}

// O snapshot chegou e o stream abriu: a conexão está ao vivo.
async function connectLive(): Promise<void> {
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
  act(() => dashboard.stream().open());
}

function connectionStatus(): string | null {
  return screen.getByRole("status").textContent;
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("AppSidebar", () => {
  it("leva à visão geral", () => {
    renderSidebar();

    expect(screen.getByRole("link", { name: "Visão geral" }).getAttribute("href")).toBe("/");
  });

  it("leva ao tráfego ao vivo", () => {
    renderSidebar();

    expect(screen.getByRole("link", { name: "Tráfego ao vivo" }).getAttribute("href")).toBe("/traffic");
  });

  it("não mostra marca no topo, nem o nome do frevo", () => {
    renderSidebar();

    expect(screen.queryByText(/frevo/i)).toBeNull();
  });

  it("mostra que está conectando antes do primeiro snapshot", () => {
    renderSidebar();

    expect(connectionStatus()).toBe("Conectando");
  });

  it("mostra que está ao vivo quando o stream abre", async () => {
    renderSidebar();

    await connectLive();

    expect(connectionStatus()).toBe("Ao vivo");
  });

  it("avisa que está reconectando quando o stream cai", async () => {
    renderSidebar();
    await connectLive();

    act(() => dashboard.stream().interrupt());

    expect(connectionStatus()).toBe("Reconectando");
  });
});
