// Baurecht fork (UPD.2): keep the rule chain (Comunica, Traqula) on the versions of the CLI (pakete/baurecht/package-lock.json). The
// packages name each other with ^, so a regenerated lockfile would mix two generations (5.4/5.5, 1.4/1.5) and the check fails or differs.
// LTplus's own packages (@ifc-lite/*) and the Traqula release they use are left alone.
const EXACT = {
  '@comunica/config-query-sparql': '5.4.1', '@comunica/query-sparql-rdfjs-lite': '5.4.1',
  '@comunica/utils-data-factory': '5.0.0', '@comunica/utils-iterator': '5.0.0',
  '@traqula/core': '1.3.0', '@traqula/chevrotain': '1.1.0',
};
const FAMILY = { '@comunica/': '5.4.0', '@traqula/': '1.4.0' };
const family = (name) => FAMILY[name.slice(0, name.indexOf('/') + 1)];
const ours = (name) => EXACT[name] ?? family(name);

function readPackage(pkg) {
  if (pkg.name?.startsWith('@ifc-lite/') || (family(pkg.name ?? '') && pkg.version !== ours(pkg.name))) return pkg;
  for (const name of Object.keys(pkg.dependencies ?? {})) if (ours(name)) pkg.dependencies[name] = ours(name);
  return pkg;
}

module.exports = { hooks: { readPackage } };
