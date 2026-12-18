import { unwrapStorageBackticks } from './scaler.ts';
import type { IngredientGroup, Recipe, RecipeStatus, SourcePlatform } from './types.ts';

const VALID_PLATFORMS = new Set<SourcePlatform>(['youtube', 'instagram', 'upload', 'paste']);
const VALID_STATUSES = new Set<RecipeStatus>(['draft', 'to_try', 'cooked']);

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    const inner = trimmed.slice(1, -1);
    return trimmed.startsWith('"')
      ? inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      : inner.replace(/''/g, "'");
  }
  return trimmed;
}

function quoteYamlIfNeeded(value: string): string {
  if (value === '') return '""';
  const needsQuotes =
    /^[\s\-?:,\[\]{}#&*!|>'"%@`]|[:#]\s|\s$/.test(value) ||
    /^(true|false|null|~|\d+(\.\d+)?)$/i.test(value);
  if (!needsQuotes) return value;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function parseFrontmatterBlock(yamlBlock: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const lines = yamlBlock.split(/\r?\n/);
  let currentListKey: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trim().startsWith('#')) {
      continue;
    }

    const listMatch = line.match(/^\s+-\s+(.*)$/);
    if (listMatch && currentListKey) {
      const arr = Array.isArray(result[currentListKey]) ? (result[currentListKey] as string[]) : [];
      arr.push(unquoteYaml(listMatch[1]));
      result[currentListKey] = arr;
      continue;
    }

    const kvMatch = line.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      currentListKey = null;
      continue;
    }

    const key = kvMatch[1];
    const rawVal = kvMatch[2].trim();

    if (rawVal === '') {
      result[key] = [];
      currentListKey = key;
      continue;
    }

    currentListKey = null;

    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      result[key] = inner
        ? inner.split(',').map((item) => unquoteYaml(item)).filter(Boolean)
        : [];
      continue;
    }

    if (rawVal === 'true') {
      result[key] = true;
      continue;
    }
    if (rawVal === 'false') {
      result[key] = false;
      continue;
    }
    if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
      result[key] = Number(rawVal);
      continue;
    }

    result[key] = unquoteYaml(rawVal);
  }

  return result;
}

function parsePositiveNumber(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return val;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

/**
 * Parse a canonical ClipChef Markdown recipe file into a structured Recipe object.
 */
export function parseRecipeMarkdown(markdown: string): Recipe {
  const normalized = markdown.replace(/^\uFEFF/, '');
  const fmMatch = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  const frontmatter = fmMatch ? parseFrontmatterBlock(fmMatch[1]) : {};
  const body = fmMatch ? fmMatch[2] : normalized;

  const title =
    typeof frontmatter.title === 'string' && frontmatter.title.trim()
      ? frontmatter.title.trim()
      : 'Untitled Recipe';
  const source_url = typeof frontmatter.source_url === 'string' ? frontmatter.source_url.trim() : '';
  const rawPlatform = typeof frontmatter.source_platform === 'string' ? frontmatter.source_platform.trim() : '';
  const source_platform: SourcePlatform = VALID_PLATFORMS.has(rawPlatform as SourcePlatform)
    ? (rawPlatform as SourcePlatform)
    : 'upload';

  const servings = Math.max(1, Math.round(parsePositiveNumber(frontmatter.servings, 2)));
  const prep_time_min = Math.round(parsePositiveNumber(frontmatter.prep_time_min, 0));
  const cook_time_min = Math.round(parsePositiveNumber(frontmatter.cook_time_min, 0));

  const rawStatus = typeof frontmatter.status === 'string' ? frontmatter.status.trim() : '';
  const status: RecipeStatus = VALID_STATUSES.has(rawStatus as RecipeStatus)
    ? (rawStatus as RecipeStatus)
    : 'draft';

  const favorite = frontmatter.favorite === true;
  const tags = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];
  const language =
    typeof frontmatter.language === 'string' && frontmatter.language.trim()
      ? frontmatter.language.trim()
      : 'en';
  const created_at =
    typeof frontmatter.created_at === 'string' && frontmatter.created_at.trim()
      ? frontmatter.created_at.trim()
      : new Date().toISOString();

  // Split body into top-level ## sections
  let currentSection: 'none' | 'ingredients' | 'steps' | 'notes' = 'none';
  const ingredientGroups: IngredientGroup[] = [];
  let currentGroup: IngredientGroup | null = null;
  const steps: string[] = [];
  const notesLines: string[] = [];

  for (const line of body.split(/\r?\n/)) {
    const h2Match = line.match(/^##\s+(.+?)\s*$/);
    if (h2Match) {
      const heading = h2Match[1].toLowerCase();
      if (heading === 'ingredients') {
        currentSection = 'ingredients';
      } else if (heading === 'steps' || heading === 'instructions' || heading === 'method') {
        currentSection = 'steps';
      } else if (heading === 'personal notes' || heading === 'notes') {
        currentSection = 'notes';
      } else {
        currentSection = 'none';
      }
      continue;
    }

    if (currentSection === 'ingredients') {
      const h3Match = line.match(/^###\s+(.+?)\s*$/);
      if (h3Match) {
        currentGroup = { name: h3Match[1].trim(), items: [] };
        ingredientGroups.push(currentGroup);
        continue;
      }

      const bulletMatch = line.match(/^\s*[-*]\s+(.+?)\s*$/);
      if (bulletMatch) {
        if (!currentGroup) {
          currentGroup = { name: '', items: [] };
          ingredientGroups.push(currentGroup);
        }
        currentGroup.items.push(bulletMatch[1]);
      }
      continue;
    }

    if (currentSection === 'steps') {
      const stepMatch = line.match(/^\s*\d+[.)]\s+(.+?)\s*$/);
      if (stepMatch) {
        steps.push(stepMatch[1]);
      } else if (line.trim() && steps.length > 0) {
        steps[steps.length - 1] = `${steps[steps.length - 1]} ${line.trim()}`;
      }
      continue;
    }

    if (currentSection === 'notes') {
      notesLines.push(line);
    }
  }

  const personalNotes = notesLines.join('\n').trim();

  return {
    title,
    source_url,
    source_platform,
    servings,
    prep_time_min,
    cook_time_min,
    status,
    favorite,
    tags,
    language,
    created_at,
    ingredientGroups: ingredientGroups.filter((g) => g.items.length > 0 || g.name !== ''),
    steps,
    personalNotes
  };
}

/**
 * Serialize a Recipe object back to the canonical ClipChef Markdown format.
 */
export function serializeRecipeMarkdown(recipe: Recipe): string {
  const tagsLine = recipe.tags.map((t) => quoteYamlIfNeeded(t.trim())).filter(Boolean).join(', ');
  const lines: string[] = [
    '---',
    `title: ${quoteYamlIfNeeded(recipe.title.trim() || 'Untitled Recipe')}`,
    `source_url: ${quoteYamlIfNeeded(recipe.source_url.trim())}`,
    `source_platform: ${recipe.source_platform}`,
    `servings: ${Math.max(1, Math.round(recipe.servings))}`,
    `prep_time_min: ${Math.max(0, Math.round(recipe.prep_time_min))}`,
    `cook_time_min: ${Math.max(0, Math.round(recipe.cook_time_min))}`,
    `status: ${recipe.status}`,
    `favorite: ${recipe.favorite ? 'true' : 'false'}`,
    `tags: [${tagsLine}]`,
    `language: ${recipe.language || 'en'}`,
    `created_at: ${recipe.created_at || new Date().toISOString()}`,
    '---',
    '',
    '## Ingredients'
  ];

  const nonEmptyGroups = recipe.ingredientGroups.filter((g) => g.items.some((i) => i.trim() !== ''));
  if (nonEmptyGroups.length > 0) {
    for (const group of nonEmptyGroups) {
      lines.push('');
      if (group.name.trim()) {
        lines.push(`### ${group.name.trim()}`);
      }
      for (const item of group.items) {
        const trimmed = item.trim();
        if (trimmed) {
          lines.push(`- ${trimmed}`);
        }
      }
    }
  }

  lines.push('', '## Steps');
  if (recipe.steps.length > 0) {
    lines.push('');
    recipe.steps.forEach((step, idx) => {
      const trimmed = unwrapStorageBackticks(step.trim());
      if (trimmed) {
        lines.push(`${idx + 1}. ${trimmed}`);
      }
    });
  }

  lines.push('', '## Personal Notes');
  if (recipe.personalNotes.trim()) {
    lines.push('', recipe.personalNotes.trim());
  }

  lines.push('');
  return lines.join('\n');
}
