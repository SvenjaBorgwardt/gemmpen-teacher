/*
  Seiten umhaengen: "Fuer folgende Seiten uebernehmen" ordnet erst alle Seiten
  der ersten Person zu und haengt sie dann weiter. Jede Seite darf danach nur in
  einer Arbeit stehen.
*/

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  readSubmission,
  removePagesFromOtherSubmissions,
  writeSubmission,
  writeTranscript,
} from "../storage";

const ROUND = "round-test";

async function withData(run: () => Promise<void>) {
  const dir = mkdtempSync(path.join(tmpdir(), "gemmpen-reassign-"));
  const previous = process.env.GEMMPEN_DATA_DIR;
  process.env.GEMMPEN_DATA_DIR = dir;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.GEMMPEN_DATA_DIR;
    else process.env.GEMMPEN_DATA_DIR = previous;
    rmSync(dir, { recursive: true, force: true });
  }
}

async function save(alias: string, pageIds: string[]) {
  const now = new Date().toISOString();
  await writeSubmission({
    id: `sub-${alias}`,
    roundId: ROUND,
    configId: "",
    studentAlias: alias,
    pages: pageIds.map((id, index) => ({ index, imagePath: `pages/${id}.png`, templateDetected: true })),
    status: "ingested",
    createdAt: now,
    updatedAt: now,
  });
}

async function pagesOf(alias: string) {
  return (await readSubmission(ROUND, `sub-${alias}`))?.pages.map((p) => [p.index, p.imagePath]);
}

test("umgehaengte Seiten verschwinden aus der frueheren Arbeit", () =>
  withData(async () => {
    await save("A101", ["p1", "p2", "p3", "p4"]);
    await save("A102", ["p1", "p3"]);
    await removePagesFromOtherSubmissions(ROUND, ["p1", "p3"], "sub-A102");
    assert.deepEqual(await pagesOf("A101"), [[0, "pages/p2.png"], [1, "pages/p4.png"]]);
    assert.deepEqual(await pagesOf("A102"), [[0, "pages/p1.png"], [1, "pages/p3.png"]]);
  }));

test("leere Arbeit ohne Transkript wird entfernt, mit Transkript bleibt sie", () =>
  withData(async () => {
    await save("A101", ["p1"]);
    await save("A102", ["p2"]);
    await writeTranscript(ROUND, {
      submissionId: "sub-A102",
      lines: [],
      unclearCount: 0,
      confirmed: false,
      updatedAt: new Date().toISOString(),
    });
    await save("A103", ["p1", "p2"]);
    await removePagesFromOtherSubmissions(ROUND, ["p1", "p2"], "sub-A103");
    assert.equal(await readSubmission(ROUND, "sub-A101"), null);
    assert.deepEqual(await pagesOf("A102"), []);
  }));
