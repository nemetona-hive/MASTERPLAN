import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Never starts the live server: every case here exits before the port check.
describe("run.sh", () => {
  it("parses as bash", () => {
    expect(spawnSync("bash", ["-n", "run.sh"]).status).toBe(0);
  });

  it("refuses an unknown option before building or launching anything", () => {
    const run = spawnSync("bash", ["run.sh", "--no-browse"], { encoding: "utf8", timeout: 20000 });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("The only option is --no-browser");
    expect(run.stdout).not.toContain("Starting Nemetona MASTERPLAN");
  });
});
