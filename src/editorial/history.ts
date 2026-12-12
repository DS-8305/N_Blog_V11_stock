import { readJobState } from '../state/jobStore.js';
import { sha256 } from './fingerprint.js';
import { readdir, readFile, lstat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { PostDocument } from '../domain/bundle.js';
import { normalize, plainTitle } from './publicText.js';

export interface Article {
  title:string;
  headings:string[];
  paragraphs:string[];
  source:string;
}

export function articleOf(post:PostDocument):Article {
  const { selectedTitle, blocks } = post;
  const paragraphs = blocks.flatMap(b => b.kind === 'paragraph' ? b.text.split(/\r?\n/) : []);
  const headings = blocks.flatMap(b => b.kind === 'heading' ? [b.text] : []);
  const labels = blocks.flatMap(b => b.kind === 'source' ? [b.text.trim()] : []);
  const source = labels.join(' ');
  return {title:plainTitle(selectedTitle), headings, paragraphs, source};
}

function fromText(raw:string):Article | undefined {
  const parts = raw.replace(/\r/g,'').trim().match(/^\[제목\]\n([\s\S]+?)\n+\[본문\]\n([\s\S]+?)(?:\n+\[(?:제목 후보|이미지 출처 URL)\]|$)/);
  if (!parts) return;
  const article:Article = {title:parts[1]!.trim(), headings:[], paragraphs:[], source:''};
  for (const line of parts[2]!.split('\n').map(t => t.trim())) {
    if (!line || /^(?:#|\[image_\d+\.|\[장소\s*:|사진 설명\s*:)/i.test(line)) continue;
    if (line.startsWith('>')) article.headings.push(line.slice(1).trim());
    else if (/^(?:자료\s*)?출처\s*[:：]/.test(line)) article.source = line;
    else article.paragraphs.push(line);
  }
  return article;
}

const sentences = new Intl.Segmenter('ko', {granularity:'sentence'});
export function partsOf(article:Article) {
  const lines = article.paragraphs.map(p => p.trim()).filter(p => p && !/^\[장소\s*:/.test(p));
  const prose = lines.flatMap(line => Array.from(sentences.segment(line), part => part.segment.trim()));
  const content = [...prose];
  while (content.length > 1 && /^(?:※|본 글은|투자 (?:결정|판단)|이 글은 투자)/.test(content.at(-1)!)) content.pop();
  return {
    title:article.title, source:normalize(article.source),
    intro:normalize(content[0] ?? ''), closing:normalize(content.at(-1) ?? ''),
    headings:article.headings.map(normalize), sentences:prose.map(normalize),
    beforeSource:normalize(prose.at(-1) ?? '')
  };
}

type Entry = {path:string; time:number; json:boolean};
const missing = (e:unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

// Inspect only the two manuscript files, never following directory or file links.
async function entries(root:string, job:string):Promise<Entry[]> {
  const files:Entry[] = [];
  let folders;
  try { folders = await readdir(root, {withFileTypes:true}); }
  catch (e) { if (missing(e)) return []; throw e; }
  for (const folder of folders) {
    if (!folder.isDirectory() || folder.isSymbolicLink() || folder.name.startsWith('.')) continue;
    const dir = join(root,folder.name);
    if (dir === job) continue;
    for (const name of ['post.json','post.txt']) {
      const path = join(dir,name);
      try {
        const stat = await lstat(path);
        if (stat.isFile()) files.push({path, time:stat.mtimeMs, json:name === 'post.json'});
      } catch (e) { if (!missing(e)) throw e; }
    }
  }
  return files;
}

export async function recentArticles(jobPath:string, current:PostDocument, out?:string) {
  const job = resolve(jobPath);
  const {exportedTextHash} = await readJobState(job);
  const roots = new Set([resolve('workspaces'), dirname(job), ...(out ? [resolve(out)] : [])]);
  const files = (await Promise.all([...roots].map(root=>entries(root,job)))).flat();
  files.sort((a,b) => b.time - a.time || a.path.localeCompare(b.path));
  const recent:ReturnType<typeof partsOf>[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const file of files) {
    if (recent.length === 10) break;
    try {
      const raw = (await readFile(file.path,'utf8')).replace(/^\uFEFF/,'');
      let article;
      if (file.json) {
        const previous = JSON.parse(raw) as PostDocument;
        if (previous.jobId === current.jobId) continue;
        article = articleOf(previous);
      } else {
        if (exportedTextHash && sha256(Buffer.from(raw)) === exportedTextHash) continue;
        article = fromText(raw);
      }
      if (!article?.title || !article.paragraphs.some(t=>t.trim())) { skipped++; continue; }
      const data = partsOf(article);
      const key = JSON.stringify([normalize(data.title), data.headings, data.sentences]);
      if (seen.has(key)) continue;
      seen.add(key);
      recent.push(data);
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof TypeError || missing(e)) { skipped++; continue; }
      throw e;
    }
  }
  return { recent, skipped };
}
