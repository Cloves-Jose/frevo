import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const BUILT_PAGE = '<!doctype html><script type="module" src="/assets/app.js"></script>';
export const BUILT_SCRIPT = "console.log('painel');";

// Um build do painel de exemplo, como o vite build o deixa: a página e os assets numa subpasta.
export class DashboardUiFixture {
  private constructor(private readonly baseDirectory: string) {}

  static async create(): Promise<DashboardUiFixture> {
    const fixture = new DashboardUiFixture(await mkdtemp(path.join(os.tmpdir(), "frevo-dashboard-ui-")));
    await mkdir(path.join(fixture.builtDirectory, "assets"), { recursive: true });
    await writeFile(path.join(fixture.builtDirectory, "index.html"), BUILT_PAGE);
    await writeFile(path.join(fixture.builtDirectory, "assets", "app.js"), BUILT_SCRIPT);
    return fixture;
  }

  get builtDirectory(): string {
    return path.join(this.baseDirectory, "built");
  }

  // Uma pasta que nunca foi criada: o frevo antes do npm run build.
  get unbuiltDirectory(): string {
    return path.join(this.baseDirectory, "never-built");
  }

  async remove(): Promise<void> {
    await rm(this.baseDirectory, { recursive: true, force: true });
  }
}
