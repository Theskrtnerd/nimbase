export function searchSkills<T extends { name: string; description: string }>(
  skills: T[],
  query: string,
) {
  const words = new Set(
    (query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
      (word) => word.length > 2,
    ),
  );
  const ranked = skills.map((skill) => {
    const text = (skill.name + " " + skill.description).toLowerCase();
    const tokens = text.match(/[\p{L}\p{N}]+/gu) ?? [];
    const score = [...words].filter(
      (word) =>
        text.includes(word) ||
        tokens.some((token) =>
          ["s", "es", "ing"].some(
            (suffix) => word === token + suffix || token === word + suffix,
          ),
        ),
    ).length;
    return { skill, score };
  });
  return ranked
    .filter((row) => row.score)
    .sort((a, b) => b.score - a.score)
    .map((row) => row.skill);
}
