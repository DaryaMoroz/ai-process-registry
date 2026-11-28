// @vitest-environment jsdom
import "./setup";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localCapability } from "@/v2/fixture-read";
import { parseRoute } from "@/v2/routes";
import { fixtureRegistryId } from "@/v2/workspace/fixtures";
import { matchesPreview, workspaceQuery, type QuickPreview, type Read } from "@/v2/workspace/model";
import { createWorkspaceTransport } from "@/v2/workspace/transport";
import { ProcessWorkspace } from "@/v2/workspace/Workspace";
import { deferred } from "./helpers";

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(listener => {
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, () => window.location.search)) };
});
const capability = localCapability("1");
const url = "/processes?registryVersion=" + fixtureRegistryId;
const registryQuery = { registryVersionId: fixtureRegistryId, viewId: "all", filters: {}, sort: "", page: 1 };
const mount = (path = url, transport = createWorkspaceTransport()) => {
  window.history.replaceState(null, "", path);
  render(<ProcessWorkspace capability={capability} transport={transport} />);
  return transport;
};

beforeEach(() => {
  for (const operation of ["pushState", "replaceState"] as const) {
    const original = window.history[operation].bind(window.history);
    vi.spyOn(window.history, operation).mockImplementation((...args) => {
      original(...args);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  }
});

describe("CX-V2-02 process workspace", () => {
  it("PW-01…06 shows operational triage, missing inputs, empty counts and supplied attention/actions", async () => {
    mount();
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Screening (V1/V2)" })).toBeVisible();
    const row = (name: string) => within(table).getByRole("button", { name }).closest("tr")!;
    expect(row("Согласование заявок")).toHaveTextContent("Приоритет A");
    expect(row("Подготовка отчётов")).toHaveTextContent("Приоритет B");
    expect(within(row("Подготовка отчётов")).getAllByText("0")).toHaveLength(2);
    expect(row("Архивирование документов")).toHaveTextContent("Недостаточно данных");
    expect(row("Архивирование документов")).not.toHaveTextContent(/Приоритет [AB]|V[12]:/);
    expect(row("Сверка реестров")).toHaveTextContent("Конфликты: 1");
    expect(within(row("Сверка реестров")).getByRole("link", { name: "Уточнить источники" })).toBeVisible();
    expect(row("Проверка доступов")).toHaveTextContent("Блокеры: 1");
    expect(within(row("Проверка доступов")).getByRole("button", { name: "Продолжить оценку" })).toBeDisabled();
    expect(table).not.toHaveTextContent(/\/25|VALUE/);
  });

  it("filters, sorts and paginates through the URL; uses only selected rows in the loaded page", async () => {
    mount(url + "&sort=name&page=2&selected=v2-fixture-archive");
    expect(await screen.findByText("Страница 2 из 2")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Архивирование документов" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Приоритет"), { target: { value: "A" } });
    expect(await screen.findByText("Найдено: 2")).toBeVisible();
    expect(window.location.search).toContain("priority=A");
    expect(window.location.search).not.toMatch(/page=|selected=/);
    fireEvent.change(screen.getByRole("textbox", { name: "Поиск" }), { target: { value: "нет такого процесса" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    expect(await screen.findByText("Нет процессов для выбранных фильтров.")).toBeVisible();
  });

  it("PW-07 / FX-A01 preserves return context and gives a nonmodal preview focus, Escape and Back", async () => {
    mount(url + "&priority=B");
    const button = await screen.findByRole("button", { name: "Обработка обращений" });
    fireEvent.click(button);
    const panel = await screen.findByRole("region", { name: "Обработка обращений" });
    const heading = within(panel).getByRole("heading", { name: "Обработка обращений" });
    expect(heading).toHaveFocus();
    expect(panel).not.toHaveAttribute("aria-modal");
    const action = await within(panel).findByRole("link", { name: "Перейти к интервью" });
    const target = new URL(action.getAttribute("href")!, window.location.origin);
    expect(target.searchParams.get("returnTo")).toBe(url + "&priority=B&selected=v2-fixture-interview");
    expect(parseRoute(["interviews"], Object.fromEntries(target.searchParams))).not.toBeNull();
    fireEvent.keyDown(heading, { key: "Escape" });
    await waitFor(() => expect(panel).not.toBeInTheDocument());
    expect(button).toHaveFocus();
    expect(window.location.search).toContain("priority=B");
    fireEvent.click(button);
    expect(await screen.findByRole("region", { name: "Обработка обращений" })).toBeVisible();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole("region", { name: "Обработка обращений" })).toBeNull());
  });

  it("FX-A02 refreshes inclusion without changing screening and saves filters as a working view", async () => {
    mount(url + "&priority=A");
    const first = await screen.findByRole("button", { name: "Согласование заявок" });
    const row = within(first.closest("tr")!);
    fireEvent.click(row.getByRole("button", { name: "Убрать из рабочего списка" }));
    expect(await row.findByRole("button", { name: "Добавить в рабочий список" })).toBeVisible();
    expect(row.getByText("Приоритет A")).toBeVisible();
    const name = screen.getByRole("textbox", { name: "Название вида" });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить вид" }));
    expect(await screen.findByText("Введите название длиной от 1 до 80 символов.")).toBeVisible();
    fireEvent.change(name, { target: { value: "Приоритетные процессы" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить вид" }));
    const option = await screen.findByRole("option", { name: "Приоритетные процессы" });
    fireEvent.change(screen.getByLabelText("Рабочий вид"), { target: { value: (option as HTMLOptionElement).value } });
    await waitFor(() => expect(screen.getByLabelText("Приоритет")).toHaveValue("A"));
    expect(window.location.search).toContain("view=saved-");
  });

  it("FX-A02 rejects stale shortlist and saved view revisions and returns safe outcomes", async () => {
    const transport = createWorkspaceTransport();
    const short = { registryVersionId: fixtureRegistryId, processId: "v2-fixture-process", expectedRevision: "1", included: false, commandId: "first" };
    expect(await transport.setShortlistInclusion(capability, short)).toMatchObject({ status: "SUCCEEDED" });
    expect(await transport.setShortlistInclusion(capability, { ...short, commandId: "stale", included: true })).toMatchObject({ status: "STALE_CONTEXT" });
    expect(await transport.readShortlistState(capability, short.registryVersionId, short.processId)).toMatchObject({ value: { included: false } });
    const save = { registryVersionId: fixtureRegistryId, expectedRevision: null, name: "Для интервью", filters: { priority: "B" }, sort: "", commandId: "save1" };
    expect(await transport.saveWorkingView(capability, save)).toMatchObject({ status: "SUCCEEDED" });
    expect(await transport.saveWorkingView(capability, { ...save, commandId: "save2" })).toMatchObject({ status: "STALE_CONTEXT" });
    expect(await transport.saveWorkingView(localCapability(undefined), save)).toMatchObject({ status: "REJECTED" });
  });

  it("FX-L06 ignores an old A response after A → B → A and rejects mismatched preview identity", async () => {
    const transport = createWorkspaceTransport();
    const old = deferred<Read<QuickPreview>>();
    const read = transport.readPreview;
    const spy = vi.spyOn(transport, "readPreview").mockImplementationOnce(() => old.promise);
    mount(url, transport);
    const first = await screen.findByRole("button", { name: "Согласование заявок" });
    fireEvent.click(first);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Подготовка отчётов" }));
    fireEvent.click(first);
    const current = await screen.findByRole("region", { name: "Согласование заявок" });
    expect(await within(current).findByText("Ручной перенос и повторная проверка")).toBeVisible();
    const [, request] = spy.mock.calls[0];
    const response = await read(capability, request, url);
    if (response.readState !== "READY") throw new Error("Missing preview");
    expect(matchesPreview({ ...response.value, requestContextRevision: "other" }, request)).toBe(false);
    await act(async () => old.resolve({ readState: "READY", value: { ...response.value, signals: [{ id: "old", label: "Устаревший ответ" }] } }));
    expect(within(current).queryByText("Устаревший ответ")).toBeNull();
  });

  it("FX-A02 preserves the saved-view draft after a fixture write failure", async () => {
    const transport = createWorkspaceTransport({ read: () => null, write: () => { throw new Error("storage offline"); } });
    mount(url, transport);
    const name = await screen.findByRole("textbox", { name: "Название вида" });
    fireEvent.change(name, { target: { value: "Черновик" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить вид" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось сохранить демонстрационные изменения");
    expect(name).toHaveValue("Черновик");
    expect(screen.queryByRole("option", { name: "Черновик" })).toBeNull();
  });

  it("FX-A01 reports an identity mismatch instead of rendering another process's preview", async () => {
    const transport = createWorkspaceTransport();
    const read = transport.readPreview;
    vi.spyOn(transport, "readPreview").mockImplementation(async (...args) => {
      const result = await read(...args);
      return result.readState === "READY" ? { ...result, value: { ...result.value, processId: "other" } } : result;
    });
    mount(url + "&selected=v2-fixture-process", transport);
    expect(await screen.findByRole("alert")).toHaveTextContent("Контекст просмотра изменился");
    expect(screen.queryByRole("heading", { name: "Сигналы возможностей" })).toBeNull();
  });

  it("handles no registry and stale registry safely", async () => {
    mount("/processes");
    expect(await screen.findByText(/Реестр не выбран/)).toBeVisible();
    act(() => window.history.pushState(null, "", "/processes?registryVersion=old"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Контекст изменился");
    expect(workspaceQuery(new URLSearchParams("page=2")).page).toBe(2);
    expect(await createWorkspaceTransport().readWorkspace(capability, registryQuery, url)).toMatchObject({ readState: "READY" });
  });
});
