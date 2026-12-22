/**
 * Every rule styled-components has generated so far, as one string. For a
 * nested rule (`.parent .child{...}`), which cssOf, matching an element's own
 * classes, does not return.
 */
export const generatedCss = () =>
  [...document.querySelectorAll("style")]
    .map((style) => style.textContent)
    .join("\n");

/**
 * The CSS styled-components generated for an element's own classes, as one
 * string of `.class{...}` rules.
 *
 * jsdom does no layout and cannot compute var(), calc(), min() or container
 * units, so for a rule built from those, what the rule says is what a test can
 * check.
 *
 * @param {Element} element a rendered styled component.
 * @returns {string} its rules, or "" when it has none.
 */
export const cssOf = (element) => {
  const sheets = generatedCss();
  return [...element.classList]
    .flatMap(
      (name) => sheets.match(new RegExp(`\\.${name}\\{[^}]*\\}`, "g")) ?? [],
    )
    .join("\n");
};
