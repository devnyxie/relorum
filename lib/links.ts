// Where Relorum itself lives, for links out of the app.
export const SOURCE_URL = "https://github.com/devnyxie/relorum";
export const DOCS_URL = "https://relorum.com/docs";
export const ISSUES_URL = `${SOURCE_URL}/issues`;

// A page, optionally with a section: "configuration#email".
export const docsUrl = (page: string) => {
  const [path, section] = page.split("#");
  return `${DOCS_URL}/${path}/${section ? `#${section}` : ""}`;
};
