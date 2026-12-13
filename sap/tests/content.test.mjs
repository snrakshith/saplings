import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeQuestions,normalizeBlocks,validAnswers,staticHtml} from '../shared/content.ts';
import {featureInput} from '../shared/siza.ts';
test('rich forms validate choices, required answers and ratings',()=>{
 const q=[{label:'Choice',kind:'select',required:true,options:['A','B']},{label:'Tags',kind:'checkbox',required:true,options:['X','Y']},{label:'Rating',kind:'rating',required:false}];
 assert.ok(normalizeQuestions(q));
 assert.equal(validAnswers(q,['A','["X"]','5']),true);
 assert.equal(validAnswers(q,['C','["X"]','5']),false);
 assert.equal(validAnswers(q,['A','[]','5']),false);
 assert.equal(validAnswers(q,['A','["X","X"]','5']),false);
 assert.equal(validAnswers(q,['A','["X"]','6']),false);
 assert.equal(validAnswers(q,['A','["X"]','']),true);
 assert.equal(validAnswers(['Legacy'],['']),false);
});
test('structured publication validates blocks and escapes HTML',()=>{
 const blocks=normalizeBlocks([{kind:'heading',text:'<script>bad</script>'},{kind:'list',text:'A\nB'}]);
 assert.ok(blocks);
 const html=staticHtml('<img src=x>',blocks);
 assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;'));
 assert.ok(html.includes('&lt;img src=x&gt;'));
 assert.ok(!html.includes('<script>'));
 assert.ok(html.includes('<li>A</li><li>B</li>'));
 assert.equal(featureInput('cms',{name:'Document',data:{body:'fallback',blocks:[{kind:'paragraph',text:''}]}}),null);
});
