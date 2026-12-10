/** Plain stdout lines, like server.py's print(..., flush=True). Never log secrets or customer data. */
export function log(line: string): void {
  process.stdout.write(line + '\n');
}
