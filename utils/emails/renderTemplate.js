const fs = require("fs");
const path = require("path");
const juiceModule = require("juice");
const juice = juiceModule.default || juiceModule;

const TEMPLATES_DIR = path.join(__dirname, "templates");
const STYLESHEET_PATH = path.join(TEMPLATES_DIR, "email.css");

const templateCache = new Map();
let cachedCss = null;

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function getCompiledTemplate(templateName) {
  if (templateCache.has(templateName)) {
    return templateCache.get(templateName);
  }

  if (cachedCss === null) {
    cachedCss = fs.readFileSync(STYLESHEET_PATH, "utf8");
  }

  const templatePath = path.join(TEMPLATES_DIR, `${templateName}.html`);
  const rawHtml = fs.readFileSync(templatePath, "utf8");
  const inlinedHtml = juice.inlineContent(rawHtml, cachedCss, {
    removeStyleTags: true,
    preserveImportant: true,
  });

  templateCache.set(templateName, inlinedHtml);
  return inlinedHtml;
}

/**
 * Renders a cached CSS-inlined HTML email template with escaped variable interpolation.
 */
function renderEmailTemplate(templateName, variables = {}) {
  const compiledHtml = getCompiledTemplate(templateName);

  return compiledHtml
    .replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) =>
      Object.prototype.hasOwnProperty.call(variables, key) ? escapeHtml(variables[key]) : ""
    )
    .trim();
}

module.exports = {
  renderEmailTemplate,
};
