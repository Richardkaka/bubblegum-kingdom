/** skill-helpers — 避免 RunController 与 SkillSystem 循环依赖的薄封装 */
import { applySkillChoice, findSkillDef } from './SkillSystem';

export const SkillSystemHelpers = {
  apply(levels: Record<string, number>, skillId: string): Record<string, number> {
    const def = findSkillDef(skillId);
    if (!def) return { ...levels };
    return applySkillChoice(levels, def);
  },
};
