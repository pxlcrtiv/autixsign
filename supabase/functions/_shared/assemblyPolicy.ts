// Assembly source policy (ticket #33) — extracted so the decision is
// testable outside the Deno entrypoint.

export interface AssemblySourceInput {
  /** Per-request watermarked copy, when the sender watermarked at send time. */
  watermarked_file_path: string | null;
  file_path: string;
}

/**
 * Where the assembler reads its input PDF from.
 *
 * The executed artifact MUST equal what the signers reviewed (the signing
 * context serves COALESCE(watermarked_file_path, file_path) — ADR-0004), so
 * assembly itself NEVER applies a watermark: watermarking happens exactly
 * once, at send time (ticket #20). If that send-time pass failed, the
 * signers saw the plain PDF and the executed copy stays plain too — the
 * sender was already warned via watermarkApplied:false.
 */
export function resolveAssemblySource(input: AssemblySourceInput): {
  sourcePath: string;
} {
  return { sourcePath: input.watermarked_file_path ?? input.file_path };
}
