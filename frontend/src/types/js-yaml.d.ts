declare module "js-yaml" {
  export function load(
    input: string,
    options?: { json?: boolean },
  ): unknown;
  export function dump(input: unknown, options?: Record<string, unknown>): string;
}
