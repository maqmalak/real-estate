/** Input masks for Pakistani identity fields, applied while typing (the server normalises again on save). */

/** 13 digits → 00000-0000000-0 (partial input formats as far as it goes). */
export function maskCnic(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

/** Pakistani mobile → 03XX-XXXXXXX; a stored +923XXXXXXXXX / 923… shows the same way. Overseas numbers (+ and not +92)
 *  are left as typed. */
export function maskMobile(raw: string): string {
  const v = raw.trimStart();
  if (v.startsWith("+") && !v.startsWith("+9") ) return v;
  let d = v.replace(/\D/g, "");
  if (v.startsWith("+") && !d.startsWith("92")) return v; // +9x other than Pakistan
  if (d.startsWith("0092")) d = d.slice(4);
  else if (d.startsWith("92")) d = d.slice(2);
  if (d.startsWith("3")) d = `0${d}`;
  d = d.slice(0, 11);
  return d.length <= 4 ? d : `${d.slice(0, 4)}-${d.slice(4)}`;
}

export interface Mask { apply: (v: string) => string; placeholder: string; maxLength: number }
const CNIC: Mask = { apply: maskCnic, placeholder: "00000-0000000-0", maxLength: 15 };
const MOBILE: Mask = { apply: maskMobile, placeholder: "03XX-XXXXXXX", maxLength: 20 };

export function maskFor(fieldname: string, options?: string): Mask | null {
  if (/(^|_)cnic$/.test(fieldname)) return CNIC;
  if (options === "Phone" || /(^|_)(mobile|mobile_no|cell|cell_no|whatsapp_no)$/.test(fieldname)) return MOBILE;
  return null;
}
