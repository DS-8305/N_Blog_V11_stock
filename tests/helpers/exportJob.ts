import { captureBundle } from './captureBundle.js';
import { loadBundle } from '../../src/editorial/loadBundle.js';
import { postReviewBasis, approvePost } from '../../src/editorial/postReview.js';

export async function exportJob(reviewed = true) {
  const { jobPath, root } = await captureBundle();
  const bundle = await loadBundle(jobPath);
  if (reviewed) await approvePost(jobPath, postReviewBasis(bundle), 'offline fixture reviewer');
  return { jobPath, root, ...bundle };
}
