/** David 16.12.: je Prüfgrösse EINE Liste «Rechtsgrundlage»: die Stellen (mit Link) und die Fundstellen des Grundwerts vereinigt. */
import type { PaketRechtsgrundlage } from '@/lib/pruefergebnis/pruefergebnis';

/** «PBG § 271» → «§ 271 PBG», «BZO Elgg Art. 47» → «Art. 47 BZO Elgg». */
export const stellenName = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^((?:PBG|ABV|BBV I{1,2}|BZO [^§]+?))\s+((?:§|Art\.).*)$/, '$2 $1');

/** «§ 271, § 273, § 274 Abs. 1 PBG» → die drei Stellen; anderer Text bleibt, wie er ist. */
function einzeln(fundstelle: string): string[] {
  return fundstelle.split(/\s*;\s*/).flatMap((teil) => {
    const t = stellenName(teil);
    // TXT1 (G5): «Art. 69 Abs. 1 und 2 BZO Bassersdorf» → die zwei Absätze, damit sie mit den Stellen zusammenfallen
    const u = /^(.*?) Abs\. (\d+) und (\d+) ([A-ZÄÖÜ].*?),?$/.exec(t);
    if (u) return [`${u[1]} Abs. ${u[2]} ${u[4]}`, `${u[1]} Abs. ${u[3]} ${u[4]}`];
    const m = /^((?:§ \d+[a-z]?(?: (?:Abs\.|Ziff\.|lit\.) \w+)*)(?:, § \d+[a-z]?(?: (?:Abs\.|Ziff\.|lit\.) \w+)*)+) ([A-ZÄÖÜ].*)$/.exec(t);
    return m ? m[1]!.split(', ').map((p) => `${p} ${m[2]}`) : t ? [t] : [];
  });
}

const schluessel = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöü§]/g, '');

export function vereinigteRechtsgrundlagen(p: { fundstellen?: readonly string[]; rechtsgrundlagen?: readonly PaketRechtsgrundlage[] }): PaketRechtsgrundlage[] {
  const aus: PaketRechtsgrundlage[] = [];
  const gesehen = new Set<string>();
  const neu = (k: string) => !gesehen.has(k) && !!gesehen.add(k);
  for (const r of p.rechtsgrundlagen ?? []) if (r.art === 'stelle' && neu(schluessel(stellenName(r.label)))) aus.push({ ...r, label: stellenName(r.label) });
  for (const f of p.fundstellen ?? []) for (const label of einzeln(f)) if (neu(schluessel(label))) aus.push({ art: 'stelle', stelle: `fundstelle:${label}`, label });
  for (const r of p.rechtsgrundlagen ?? []) if (r.art === 'begruendung' && neu(schluessel(stellenName(r.text)))) aus.push(r);
  return aus;
}
