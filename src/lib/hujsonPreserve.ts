import {
  applyEdits,
  modify,
  parse,
  type FormattingOptions,
  type ParseError,
} from "jsonc-parser";
import { defaultPolicy, stringifyAclPolicy, type AclPolicy } from "@/lib/aclPolicy";

const FORMAT_OPTS: FormattingOptions = {
  tabSize: 2,
  insertSpaces: true,
  eol: "\n",
};

/**
 * 使用 jsonc-parser 对单个顶层路径执行局部 AST 增量补丁，100% 保留其余行的 // 与块注释。
 */
export function patchHujsonPath(
  sourceText: string,
  path: Array<string | number>,
  value: unknown,
): string {
  const base = sourceText.trim()
    ? sourceText
    : stringifyAclPolicy(defaultPolicy());
  const edits = modify(base, path, value, {
    formattingOptions: FORMAT_OPTS,
  });
  if (edits.length === 0) return base;
  const out = applyEdits(base, edits);
  return out.endsWith("\n") ? out : `${out}\n`;
}

/**
 * 对比新旧策略对象发生变更的顶层键，仅对差异键应用 jsonc-parser 无损编辑，完整保留用户手写注释。
 */
export function applyPolicyDiffLossless(
  sourceText: string,
  prevPolicy: AclPolicy,
  nextPolicy: AclPolicy,
): string {
  if (!sourceText.trim()) {
    return stringifyAclPolicy(nextPolicy);
  }

  const errors: ParseError[] = [];
  parse(sourceText, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (errors.length > 0) {
    return stringifyAclPolicy(nextPolicy);
  }

  let current = sourceText;
  const allKeys = new Set([
    ...Object.keys(prevPolicy),
    ...Object.keys(nextPolicy),
  ]);

  for (const key of allKeys) {
    const prevVal = prevPolicy[key];
    const nextVal = nextPolicy[key];
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      const edits = modify(current, [key], nextVal, {
        formattingOptions: FORMAT_OPTS,
      });
      if (edits.length > 0) {
        current = applyEdits(current, edits);
      }
    }
  }

  return current.endsWith("\n") ? current : `${current}\n`;
}
