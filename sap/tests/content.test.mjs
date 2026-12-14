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

test('CSV export prevents spreadsheet formula execution',async()=>{
 const {csvCell,csvRows}=await import('../shared/csv.ts');
 assert.equal(csvCell('=2+2'),'"\'=2+2"');
 assert.equal(csvCell('  +2'),'"\'  +2"');
 assert.equal(csvCell('a"b'),'"a""b"');
 assert.equal(csvRows([['a','b']]),'"a","b"\r\n');
});
test('targeting rules use ordered, explicit attribute matches',async()=>{
 const {evaluateFlag,flagRules}=await import('../shared/siza.ts');
 const rules=[{attribute:'plan',operator:'eq',values:['pro'],enabled:true},{attribute:'region',operator:'in',values:['EU'],enabled:false}];
 const record={id:'flag',state:'enabled',data:{rules,rolloutPercent:0}};
 assert.ok(flagRules(rules));
 assert.equal(evaluateFlag(record,'account',{plan:'pro',region:'EU'}),true);
 assert.equal(evaluateFlag(record,'account',{region:'EU'}),false);
 assert.equal(evaluateFlag(record,'account',{}),false);
 assert.equal(flagRules([{attribute:'plan',operator:'regex',values:['.*'],enabled:true}]),null);
});

test('conditional form branches cannot submit hidden fields',()=>{
 const q=[{label:'More?',kind:'radio',required:true,options:['yes','no']},{label:'Details',kind:'text',required:true,showWhen:{question:0,equals:'yes'}}];
 assert.equal(validAnswers(q,['no','']),true);
 assert.equal(validAnswers(q,['no','hidden']),false);
 assert.equal(validAnswers(q,['yes','']),false);
 assert.equal(validAnswers(q,['yes','detail']),true);
 assert.equal(normalizeQuestions([{...q[1],showWhen:{question:0,equals:'yes'}}]),null);
});

test('adapted Forma numeric, date and email rules and safe additional content blocks',()=>{
 const questions=[{kind:'email',label:'Email',required:true},{kind:'number',label:'Amount',required:true,min:1,max:10},{kind:'date',label:'Date',required:true}];
 assert.equal(validAnswers(questions,['person@example.invalid','3.5','2026-02-28']),true);
 assert.equal(validAnswers(questions,['invalid','3','2026-02-28']),false);
 assert.equal(validAnswers(questions,['person@example.invalid','11','2026-02-28']),false);
 assert.equal(validAnswers(questions,['person@example.invalid','3','2026-02-30']),false);
 const html=staticHtml('Code',[{kind:'code',text:'<script>alert(1)</script>'},{kind:'divider',text:''}]);
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('<hr>'));assert.ok(!html.includes('<script>'));
});
