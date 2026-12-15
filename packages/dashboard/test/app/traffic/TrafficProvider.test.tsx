import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TrafficProvider } from "../../../src/app/traffic/TrafficProvider";
import { EventSources, FakeEventSource } from "../../support/fake-event-source";
import { buildSnapshot } from "../../support/traffic-snapshot";

let sources: EventSources;

beforeEach(() => {
  sources = new EventSources();
  vi.stubGlobal("fetch", async () => Response.json(buildSnapshot()));
  vi.stubGlobal("EventSource", class extends FakeEventSource {
    constructor(url: string) {
      super(url);
      sources.opened.push(this);
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openDashboard(): Promise<void> {
  render(<TrafficProvider>painel</TrafficProvider>);
  await waitFor(() => expect(sources.opened).toHaveLength(1));
}

function dispatchToPage(name: "pagehide" | "pageshow"): void {
  act(() => window.dispatchEvent(new Event(name)));
}

describe("TrafficProvider", () => {
  it("fecha o stream quando a pessoa sai da página, para não gastar as conexões do navegador", async () => {
    await openDashboard();

    dispatchToPage("pagehide");

    expect(sources.latest().closed).toBe(true);
  });

  it("volta a acompanhar o tráfego quando a página reaparece pelo histórico", async () => {
    await openDashboard();
    dispatchToPage("pagehide");

    dispatchToPage("pageshow");

    await waitFor(() => expect(sources.opened).toHaveLength(2));
    expect(sources.latest().closed).toBe(false);
  });

  it("não abre um segundo stream no pageshow da primeira abertura", async () => {
    await openDashboard();

    dispatchToPage("pageshow");
    await Promise.resolve();

    expect(sources.opened).toHaveLength(1);
  });
});
