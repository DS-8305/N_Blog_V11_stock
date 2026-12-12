import { it, expect } from 'vitest';
import sharp from 'sharp';
import {folderName, imageExtension} from '../../src/editorial/compileDraft.js';

it('sanitizes forbidden and control characters, device names, dots and Unicode length',()=>{
  for(const name of ['..',' CON  .','Aux.txt','Lpt9','cOm1.ext','<>:?*']) expect(folderName(name,'task-7')).toBe('task-7');
  expect(folderName('  가 *"<>:|/\\?\t\u0000 나 ... ', 'test')).toBe('가 나');
  expect(folderName('가'.repeat(119)+'😀이후', 'test')).toBe('가'.repeat(119)+'😀');
  expect(folderName('가'.repeat(119)+'.더', 'test')).toBe('가'.repeat(119));
});

it('infers png, jpg and webp from actual bytes and rejects non-images',async ()=>{
  const source = sharp({create:{width:16,height:20,channels:3,background:'#346'}});
  expect(await imageExtension(await source.png().toBuffer())).toBe('png');
  expect(await imageExtension(await source.jpeg().toBuffer())).toBe('jpg');
  expect(await imageExtension(await source.webp().toBuffer())).toBe('webp');
  await expect(imageExtension(Buffer.from('broken'))).rejects.toThrow();
});
