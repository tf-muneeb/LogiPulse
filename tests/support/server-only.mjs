// Lets unit tests import server modules: resolves `server-only` to its own no-op build,
// exactly as Next.js does on the server. Loaded with `node --import`.
import { createRequire, registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

// Resolving (not loading) the guard gives its folder; empty.js sits next to it.
const pkg = createRequire(import.meta.url).resolve("server-only");
const empty = pathToFileURL(join(dirname(pkg), "empty.js")).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: empty, shortCircuit: true };
    return next(specifier, context);
  },
});
