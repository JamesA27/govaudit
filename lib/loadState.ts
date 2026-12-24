import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { StateFile } from "./types";

export const loadState = async (code: string): Promise<StateFile> => JSON.parse(await readFile(join(process.cwd(), "public/data/states", `${code}.json`), "utf8"));
