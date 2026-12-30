// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { DeclineOffer } from "./DeclineOffer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("«Ya no me interesa» no cambia nada hasta confirmarlo (Fase 17, DECISIONS A53)", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('{"success":true}', { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  render(<DeclineOffer token="tok" />);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: "Quiero mi lugar" }).getAttribute("href")).toBe(
    "/lugar/tok",
  );
  fireEvent.click(screen.getByRole("button", { name: "Sí, dejar mi lugar" }));
  await screen.findByRole("heading", { name: "Listo" });
  expect(fetchMock.mock.lastCall![0]).toBe("/api/waitlist/decline");
});
