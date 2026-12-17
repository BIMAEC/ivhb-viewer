// Platzhalter für @ifc-lite/wasm/semantic (braucht Rust und ist nicht auf npm): ohne ihn bricht der Bau ab.
// Im gehosteten Viewer meldet diese Funktion beim Aufruf einen Fehler; die Baurechtsprüfung braucht sie nicht.
import { existsSync, writeFileSync } from 'node:fs';

const ziel = new URL('../../packages/wasm/pkg-semantic/ifc-lite-semantic.js', import.meta.url);
if (!existsSync(ziel)) {
  writeFileSync(ziel, "export default async function init() { throw new Error('Semantische Regeln sind in der gehosteten Version nicht enthalten.'); }\nexport class SemanticGraph {}\n");
}
