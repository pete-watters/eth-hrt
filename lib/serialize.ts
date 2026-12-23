export type Json =
  | null
  | string
  | number
  | boolean
  | { [k: string]: Json }
  | Json[];

function replaceBigInt(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

export function toJSON(value: unknown): Json {
  const parsed: Json = JSON.parse(JSON.stringify(value, replaceBigInt));
  return parsed;
}
