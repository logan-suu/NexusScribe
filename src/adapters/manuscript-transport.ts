import type {Action} from './types.js';

export const MAX_AGENT_BODY_BYTES = 128 * 1024;
const MAX_SOURCE_EXCERPT = 1600;
const textBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export const MANUSCRIPT_PROJECTION = 'bounded-manuscript-v1';
export const MANUSCRIPT_PROJECTION_GUIDANCE = 'The manuscript source list is partial. A source marked omitted has no prose present. An excerpt is an exact excerpt at the given start (UTF-16 index in the original revision), never the entire source. Other evidence offsets refer to the original revision. Do not infer any fact or its absence from missing text. Read chapter positions as earlier or later than the target; later prose does not give characters earlier knowledge. Review/modify only the exact candidate text or beforeText/afterText supplied separately, as appropriate.';

function excerpt(text: string, fromEnd: boolean) {
 if (text.length <= MAX_SOURCE_EXCERPT) return {text, transportText: 'complete', transportStart: 0};
 let start = fromEnd ? text.length - MAX_SOURCE_EXCERPT : 0;
 let end = fromEnd ? text.length : MAX_SOURCE_EXCERPT;
 // These positions are JavaScript UTF-16 offsets; don't split a surrogate pair.
 if (start && /[\uDC00-\uDFFF]/.test(text[start])) start++;
 if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end])) end--;
 return {text: text.slice(start, end), transportText: 'excerpt', transportStart: start};
}

function projectManuscript(action: Action, input: unknown): unknown {
 if (!['generateChapter','generateProse','reviewChapter','reviseProse','extractMemory','interpretRevision'].includes(action)) return input;
 if (!record(input) || !record(input.context) || !Array.isArray(input.context.sources)) return input;
 const {context} = input;
 const sources = (context.sources as unknown[]).filter(record);
 // Enriched, positional application sources only. Leave historical/external callers to
 // the normal contract, rather than infer acceptance from unknown legacy fields.
 if (!sources.length || sources.length !== (context.sources as unknown[]).length ||
     sources.some((s, i) => s.chapterIndex !== i || typeof s.chapterId !== 'string' ||
       typeof s.text !== 'string' || !['accepted_manuscript','planned_content','unaccepted_manuscript'].some(role => role === s.role)) ||
     new Set(sources.map(s => s.chapterId)).size !== sources.length) return input;
 const generation = action === 'generateChapter' || action === 'generateProse';
 const target = generation && typeof input.chapterIndex === 'number' ? input.chapterIndex :
   sources.findIndex(s => s.chapterId === input.chapterId);
 if (!Number.isInteger(target) || target < 0 || target >= sources.length) return input;
 const accepted = (s: Record<string, unknown>) =>
   s.role === 'accepted_manuscript' && s.chapterStatus === 'ACCEPTED' && s.syncStatus === 'CLEAN';
 // Extraction can only cite candidate paragraphs, so no other raw chapter text is needed.
 const previous = action === 'extractMemory' ? [] : sources.slice(0, target).filter(accepted).slice(-2);
 const following = action === 'extractMemory' ? undefined : sources.slice(target + 1).find(accepted);
 // Some imported projects keep a duplicate of their initial prose in config.chapters.
 // The outline contains the generation target; do not send this legacy seed as prose.
 const project = generation && record(input.project)
   ? {project:Object.fromEntries(Object.entries(input.project).filter(([key])=>key!=='chapters'))} : {};
 return {...input, ...project, context: {...context, manuscriptProjection: MANUSCRIPT_PROJECTION, sources: sources.map((source, index) => {
   const text = source.text as string;
   // Review/scene-intent keep the target's ID, position and revision. Interpretation
   // additionally validates equality with the exact saved afterText, so don't trim it.
   if (action === 'interpretRevision' && index === target) return {...source, transportText: 'complete', transportStart: 0};
   if (previous.includes(source) || source === following) return {...source, ...excerpt(text, index < target)};
   return {...source, text: '', transportText: 'omitted'};
 })}};
}

/** Transport-only view; the authoring domain must bind responses to its full local snapshot. */
export function boundManuscriptInput(action: Action, input: unknown): unknown {
 if (textBytes({action, input}) <= MAX_AGENT_BODY_BYTES) return input;
 const projected = projectManuscript(action, input);
 if (textBytes({action, input: projected}) > MAX_AGENT_BODY_BYTES) {
   const label = action === 'reviseProse' ? '改稿' : '模型';
   throw Object.assign(Error(`${label}请求超过 128 KiB，无法提交；已保存的正文和设定未更改`), {code:'BODY_TOO_LARGE'});
 }
 return projected;
}

export function manuscriptProjectionGuidance(input: unknown): string {
 return record(input) && record(input.context) && input.context.manuscriptProjection === MANUSCRIPT_PROJECTION
   ? ` ${MANUSCRIPT_PROJECTION_GUIDANCE}` : '';
}
