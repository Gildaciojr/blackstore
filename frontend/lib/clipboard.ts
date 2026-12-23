/** Falso quando o navegador não permite copiar; a tela orienta a copiar à mão. */
export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
