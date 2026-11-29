import js from "@eslint/js";
import ts from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
const hex = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\da-f])/i;
const tokenColors = {
  create(context) {
    function check(node, value) {
      if (typeof value === "string" && hex.test(value))
        context.report({ node, message: "Use a token for colours." });
    }
    return {
      Literal(node) {
        check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked);
      },
    };
  },
};
export default defineConfig(
  globalIgnores(["dist/**", ".data/**", "coverage/**"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ts.configs.recommended],
  },
  { files: ["web/**/*.tsx"], extends: [hooks.configs.flat.recommended] },
  {
    files: ["web/**/*.tsx"],
    ignores: ["web/components/ui/**"],
    plugins: { design: { rules: { "token-colours": tokenColors } } },
    rules: {
      "design/token-colours": "error",
      "no-restricted-syntax": [
        "error",
        ...[
          "JSXOpeningElement[name.name=/^(button|input|select|textarea)$/]",
          "JSXAttribute[name.name='role'][value.value='button']",
          "JSXAttribute[name.name='role'][value.expression.value='button']",
        ].map((selector) => ({
          selector,
          message: "Use the primitives in web/components/ui.",
        })),
      ],
    },
  },
);
