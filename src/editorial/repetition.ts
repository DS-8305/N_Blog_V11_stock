import { articleOf, partsOf, recentArticles } from './history.js';
import type { PostDocument, ValidationIssue } from '../domain/bundle.js';
import { normalize, rules } from './publicText.js';
import { titleEnding } from './titleDiversity.js';

// Normalized Levenshtein similarity. Only two rows are needed per comparison.
function similar(a:string, b:string) {
  if (!a || !b) return false;
  if (a === b) return true;
  const length = Math.max(a.length,b.length);
  if (Math.min(a.length,b.length) / length < rules.similarity) return false;
  let row = Array.from({length:b.length+1}, (_,i)=>i);
  for (let i=1; i<=a.length; i++) {
    const next = [i];
    for (let j=1; j<=b.length; j++) {
      next.push(Math.min(next[j-1]!+1, row[j]!+1, row[j-1]! + Number(a[i-1] !== b[j-1])));
    }
    row = next;
  }
  return 1 - row[b.length]! / length >= rules.similarity;
}

export type Comparison = {
  compared:number; similarity:number; errors:ValidationIssue[]; warnings:ValidationIssue[];
};
export async function checkRepetition(jobPath:string, post:PostDocument, out?:string):Promise<Comparison> {
  const now = partsOf(articleOf(post));
  const {recent, skipped} = await recentArticles(jobPath, post, out);
  const errors:ValidationIssue[] = [], warnings:ValidationIssue[] = [];
  const warn = (code:string,message:string) => warnings.push({code,path:'history',message});
  if (skipped) warn('history_skipped','해석할 수 없는 이전 원고 ' + skipped + '개를 제외했습니다.');
  function check(code:string, label:string, matches:(other:typeof now)=>boolean) {
    const index = recent.findIndex(matches);
    if (index >= 0) errors.push({code,path:'recent.'+index,message:label+' 문구가 최근 '+(index+1)+'번째 글과 겹칩니다.'});
  }
  check('repeated_intro','도입 첫 문장',other=>similar(now.intro,other.intro));
  for (const [i,h] of now.headings.entries()) {
    check('repeated_heading','소제목 '+(i+1),other=>other.headings.some(t=>similar(h,t)));
  }
  check('repeated_closing','마무리',other=>similar(now.closing,other.closing));
  check('repeated_before_source','출처 직전',other=>similar(now.beforeSource,other.beforeSource));
  check('title_ending_matches_recent','제목 끝맺음',other=>normalize(titleEnding(now.title))===normalize(titleEnding(other.title)));
  const count = recent.filter(r=>/[?？]\s*$/.test(r.title)).length;
  if (count >= rules.questionWarningCount) warn('question_titles','최근 글 중 '+count+'개가 질문형 제목입니다. 서술형 제목도 검토하세요.');
  return {compared:recent.length,similarity:rules.similarity,errors,warnings};
}
