"use client";
import { useEffect, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Loads one file from public/data. `undefined` while loading, `null` if it failed. */
export function useJson<T>(file: string | null | undefined) {
  const [got, setGot] = useState<{ file: string; data: T | null }>();
  useEffect(() => {
    if (!file) return;
    let live = true;
    fetch(`${BASE}/data/${file}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data) => live && setGot({ file, data })).catch(() => live && setGot({ file, data: null }));
    return () => { live = false; };
  }, [file]);
  return got?.file === file ? got?.data : undefined;
}
