/** Danish genitive of a name: "Mikkels", but "Jonas'". */
export function possessive(name: string): string {
  return /[sxz]$/i.test(name) ? `${name}'` : `${name}s`;
}
