import path from "node:path";

/** Where tests/global-setup.ts writes the schema snapshot that tests/helpers/db.ts boots from. */
export const TEMPLATE_PATH = path.resolve(__dirname, "../../node_modules/.cache/aims-tests/template.tar.gz");
