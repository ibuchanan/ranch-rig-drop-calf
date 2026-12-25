import { type Capability, noOp } from "../core/capability.ts";
import { readOptionalFile } from "../core/files.ts";
import type { ProjectBlueprint } from "../core/project.ts";
import { EVALS_TEMPLATE, templateTree } from "../core/templates.ts";

export const AIDEV_TEMPLATE = "templates/aidev/forge-app";
export const LIBRARY_AIDEV_TEMPLATE = "templates/aidev/library";
export const AGENT_SKILL_AIDEV_TEMPLATE = "templates/aidev/agent-skill";
export const TOOL_AIDEV_TEMPLATE = "templates/aidev/tool";

type AidevOptions = {
  /** Authored template tree path. */
  guidance: string;
};

export function aidev({ guidance }: AidevOptions): Capability {
  const seed = (project: ProjectBlueprint) => {
    project.templates.push(
      templateTree(guidance, async (destination, source) => {
        const text = await source.file("AGENTS.md").contents();
        const evalsSelected = project.templates.some(
          (template) => template.path === EVALS_TEMPLATE,
        );
        const evals = evalsSelected
          ? await readOptionalFile(source, "evals.md")
          : undefined;
        return destination.withNewFile("AGENTS.md", text + (evals ?? ""));
      }),
    );
  };
  return {
    name: "aidev",
    documentation: {
      tools: [
        {
          name: "AGENTS.md",
          url: "https://agents.md/",
          purpose:
            "Gives coding agents repository-specific instructions; human guidance, not executable config.",
        },
      ],
      init: `Seed authored agent guidance from ${guidance} in AGENTS.md.`,
    },
    selection: { without: true, default: true },
    init: seed,
    update: noOp(
      "Agent guidance is init-only and owner-managed; update preserves edits and does not restore a deleted AGENTS.md.",
    ),
    validate: noOp(
      "AGENTS.md is human guidance, not consuming-tool configuration; checking referenced scripts would check guidance policy, not tool acceptance.",
    ),
  };
}
