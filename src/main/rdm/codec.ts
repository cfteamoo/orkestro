// RDM password codec: SafePassword ⇄ plain text.
//
// The .rdm structure (folders, RDP, SSH, addresses, usernames) is imported and exported
// without this codec. Passwords depend on how the RDM export was made:
//   1) With a master key (passphrase): the file is encrypted with a key derived from the
//      passphrase the owner chose — decrypting one's own file with a known passphrase.
//      Implementing it needs one sample export with made-up data to match the format.
//   2) Without a master key: passwords are protected by RDM's built-in key. Orkestro does
//      not handle this format.
// Until the passphrase format is implemented the functions return null: import brings the
// structure, and passwords are marked as missing.

export interface RdmCodec {
  /** SafePassword (base64) → plain text, or null if it can't be decoded. */
  decode(safePassword: string): string | null
  /** Plain text → SafePassword, or null if the codec is unavailable. */
  encode(plaintext: string): string | null
  /** Whether passwords can be transferred (passphrase given and format known). */
  readonly available: boolean
}

/** Codec without a passphrase: structure only, no passwords. */
export const structureOnlyCodec: RdmCodec = {
  available: false,
  decode: () => null,
  encode: () => null
}

/**
 * Pick the codec for a file. passphrase = the RDM master key passphrase, if the owner set one.
 * Until the master key format is supported, structureOnlyCodec is always returned.
 */
export function codecFor(_passphrase?: string): RdmCodec {
  return structureOnlyCodec
}
